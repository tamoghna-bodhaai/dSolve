import { randomBytes } from "node:crypto";
import type { AttemptReview } from "./attempt";
import { cfgUsd } from "./config";
import { charge, priceOf } from "./credits";
import { db } from "./db";
import { type LiveState, type LiveTurn, RULING_CAP_USD, type Wallet, emptyLiveState } from "./live";
import type { LiveView, PageState } from "./live-view";
import { markSolve } from "./solves";

/** Live sessions in Postgres: one per question, owned by the student. */

export interface LiveRow {
  solve_id: string;
  user_id: string;
  state: LiveState;
  thread: LiveTurn[];
  budget_usd: number;
  spent_usd: number;
  paid: boolean;
  credits: number;
  /** What the last picture showed. */
  page: PageState | null;
  /** A phone is connected as this session's camera. */
  phone: boolean;
  /** A picture is being read right now. */
  checking: boolean;
}

const sessionBudget = () => Math.max(0.03, cfgUsd("DSOLVE_LIVE_BUDGET_USD"));

export const isExhausted = (s: Pick<LiveRow, "budget_usd" | "spent_usd">) => s.budget_usd - s.spent_usd < RULING_CAP_USD;

export async function getSession(userId: string, solveId: string): Promise<LiveRow | null> {
  const [r] = await db()<LiveRow[]>`
    SELECT *, COALESCE(phone_seen > now() - interval '15 seconds', false) AS phone,
      COALESCE(checking_since > now() - interval '90 seconds', false) AS checking
    FROM live_sessions WHERE solve_id = ${solveId} AND user_id = ${userId}`;
  return r ?? null;
}

/** Opens the session for a question, or returns the one already there. Free. */
export async function openSession(userId: string, solveId: string): Promise<LiveRow> {
  const sql = db();
  await sql`
    INSERT INTO live_sessions (solve_id, user_id, state, budget_usd)
    VALUES (${solveId}, ${userId}, ${sql.json(emptyLiveState() as never)}, ${sessionBudget()})
    ON CONFLICT (solve_id) DO UPDATE SET page = NULL WHERE live_sessions.user_id = ${userId}`;
  const s = await getSession(userId, solveId);
  if (!s) throw new Error("Live session could not be opened.");
  return s;
}

/** Charges for a session the first time its page is readable. Returns the credits taken. */
export async function payOnce(userId: string, solveId: string): Promise<{ charged: number; balance: number | null }> {
  const price = priceOf("live");
  // Claiming the row first means two frames in flight can't both pay.
  const claimed = await db()`
    UPDATE live_sessions SET paid = true, credits = credits + ${price}
    WHERE solve_id = ${solveId} AND user_id = ${userId} AND NOT paid RETURNING solve_id`;
  if (!claimed.length) return { charged: 0, balance: null };
  try {
    return { charged: price, balance: await charge(userId, price, "live", solveId) };
  } catch (err) {
    await db()`UPDATE live_sessions SET paid = false, credits = credits - ${price} WHERE solve_id = ${solveId}`;
    throw err;
  }
}

/** Buys another session's worth of checking. False if there is still some left. */
export async function extendSession(userId: string, solveId: string): Promise<{ ok: boolean; charged: number; balance: number | null }> {
  const price = priceOf("live");
  const add = sessionBudget();
  const claimed = await db()`
    UPDATE live_sessions SET budget_usd = budget_usd + ${add}, credits = credits + ${price}
    WHERE solve_id = ${solveId} AND user_id = ${userId} AND paid AND budget_usd - spent_usd < ${RULING_CAP_USD}
    RETURNING solve_id`;
  if (!claimed.length) return { ok: false, charged: 0, balance: null };
  try {
    return { ok: true, charged: price, balance: await charge(userId, price, "live", solveId) };
  } catch (err) {
    await db()`UPDATE live_sessions SET budget_usd = budget_usd - ${add}, credits = credits - ${price} WHERE solve_id = ${solveId}`;
    throw err;
  }
}

/** The session's spend cap as one conditional UPDATE, so parallel requests can't overspend. */
export function walletFor(solveId: string): Wallet {
  return {
    async reserve(usd) {
      const r = await db()`
        UPDATE live_sessions SET spent_usd = spent_usd + ${usd}
        WHERE solve_id = ${solveId} AND spent_usd + ${usd} <= budget_usd RETURNING solve_id`;
      return r.length > 0;
    },
    async settle(reserved, actual) {
      await db()`UPDATE live_sessions SET spent_usd = GREATEST(0, spent_usd + ${actual - reserved}) WHERE solve_id = ${solveId}`;
    },
  };
}

/**
 * The link a phone opens to become this session's camera. An unexpired code is
 * kept, so reloading the laptop doesn't cut off a phone already propped up.
 */
export async function phoneCode(userId: string, solveId: string): Promise<string | null> {
  const [r] = await db()<{ phone_code: string }[]>`
    UPDATE live_sessions SET
      phone_code = CASE WHEN phone_expires > now() THEN phone_code ELSE ${randomBytes(18).toString("base64url")} END,
      phone_expires = now() + interval '3 hours'
    WHERE solve_id = ${solveId} AND user_id = ${userId} RETURNING phone_code`;
  return r?.phone_code ?? null;
}

/** Whose session a phone's code belongs to. Also notes that the phone is there. */
export async function phoneOwner(code: unknown): Promise<{ userId: string; email: string; solveId: string } | null> {
  if (typeof code !== "string" || code.length !== 24) return null;
  const [r] = await db()<{ user_id: string; email: string; solve_id: string }[]>`
    UPDATE live_sessions l SET phone_seen = now() FROM users u
    WHERE l.phone_code = ${code} AND l.phone_expires > now() AND u.id = l.user_id AND u.status = 'active'
    RETURNING l.user_id, u.email, l.solve_id`;
  return r ? { userId: r.user_id, email: r.email, solveId: r.solve_id } : null;
}

const MAX_SDP = 30_000;

/** The laptop's request for the phone's video. Replaces any earlier one. */
export async function offerFeed(userId: string, solveId: string, id: string, sdp: string): Promise<boolean> {
  if (sdp.length > MAX_SDP) return false;
  const r = await db()`
    UPDATE live_sessions SET feed_id = ${id}, feed_offer = ${sdp}, feed_answer = NULL
    WHERE solve_id = ${solveId} AND user_id = ${userId} RETURNING solve_id`;
  return r.length > 0;
}

export async function feedAnswer(userId: string, solveId: string, id: string): Promise<string | null> {
  const [r] = await db()<{ feed_answer: string | null }[]>`
    SELECT feed_answer FROM live_sessions WHERE solve_id = ${solveId} AND user_id = ${userId} AND feed_id = ${id}`;
  return r?.feed_answer ?? null;
}

/** A request the phone hasn't answered yet. */
export async function pendingFeed(solveId: string): Promise<{ id: string; sdp: string } | null> {
  const [r] = await db()<{ id: string; sdp: string }[]>`
    SELECT feed_id AS id, feed_offer AS sdp FROM live_sessions
    WHERE solve_id = ${solveId} AND feed_offer IS NOT NULL AND feed_answer IS NULL`;
  return r ?? null;
}

export async function answerFeed(solveId: string, id: string, sdp: string): Promise<void> {
  if (sdp.length > MAX_SDP) return;
  await db()`UPDATE live_sessions SET feed_answer = ${sdp} WHERE solve_id = ${solveId} AND feed_id = ${id} AND feed_answer IS NULL`;
}

export async function setChecking(solveId: string, on: boolean): Promise<void> {
  await db()`UPDATE live_sessions SET checking_since = CASE WHEN ${on}::boolean THEN now() END WHERE solve_id = ${solveId}`;
}

export async function saveState(solveId: string, state: LiveState, page: PageState): Promise<void> {
  const sql = db();
  await sql`UPDATE live_sessions SET state = ${sql.json(state as never)}, page = ${page}, updated_at = now() WHERE solve_id = ${solveId}`;
}

export async function addTurn(solveId: string, turn: LiveTurn): Promise<void> {
  const sql = db();
  await sql`UPDATE live_sessions SET thread = thread || ${sql.json([turn] as never)}, updated_at = now() WHERE solve_id = ${solveId}`;
}

/**
 * A confirmed finish: recorded as an ordinary correct attempt, so history and
 * the admin's solve page show it with no second code path, and unlocked.
 */
export async function finishSession(userId: string, solveId: string, state: LiveState, credits: number): Promise<void> {
  const review: AttemptReview = {
    transcript: state.lines.join("\n\n"),
    studentAnswer: state.lines[state.lines.length - 1] ?? "",
    finalAnswerMatches: true,
    firstError: null,
    strengths: [],
    fixes: [],
    verdict: "correct",
    summary: "You worked this out yourself, live, and your final answer is right.",
  };
  if (!(await markSolve(userId, solveId, { unlock: true }))) return;
  const sql = db();
  await sql`
    INSERT INTO attempts (solve_id, user_id, review, verdict, credits)
    VALUES (${solveId}, ${userId}, ${sql.json(review as never)}, 'correct', ${credits})`;
}

/** What the browser gets: the student's own lines and marks, never the reference. */
export function viewOf(s: LiveRow): LiveView {
  const { lines, wrong, unsure, done } = s.state;
  return { lines, wrong, unsure, done, thread: s.thread, paid: s.paid, exhausted: isExhausted(s), page: s.page, phone: s.phone, checking: s.checking };
}
