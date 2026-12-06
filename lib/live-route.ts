import { type StudentSession, requireUser } from "./auth";
import type { CallRecord } from "./budget";
import { InsufficientCreditsError } from "./credits";
import { HttpError, ipOf } from "./http";
import { begin } from "./inflight";
import { runLiveCheck } from "./live";
import { finishSession, getSession, isExhausted, payOnce, saveState, setChecking, viewOf, walletFor } from "./live-session";
import { MissingApiKeyError } from "./openrouter";
import { ImageTooLargeError, parseImageInput } from "./pipeline";
import { take } from "./ratelimit";
import type { Classification, Solution } from "./schemas";
import { getSolveRow } from "./solves";
import { StudyBudgetError } from "./study";
import { callsCost, logUsage } from "./usage";

/** Shared by the live routes: who is asking, and about which locked question. */
export async function liveContext(req: Request, solveId: unknown, bucket: string) {
  const user: StudentSession = await requireUser(req);
  const limit = take(`${bucket}:${user.userId}`);
  if (!limit.ok) throw new HttpError(429, `Too many requests. Try again in ${limit.retryAfter}s.`);
  return { user, ...(await lockedQuestion(user.userId, solveId)) };
}

async function lockedQuestion(userId: string, solveId: unknown) {
  const row = typeof solveId === "string" ? await getSolveRow(solveId) : null;
  if (!row || row.user_id !== userId) throw new HttpError(404, "Not found.");
  if (!row.locked || row.status !== "ok" || !row.solution || !row.classification) {
    throw new HttpError(409, "This question's solution is already open.");
  }
  return { solveId: row.id, ref: { classification: row.classification as Classification, solution: row.solution as Solution } };
}

/**
 * Reads one picture of a student's page, from their own browser or from a
 * phone connected to the session. The picture is read and dropped, never stored.
 */
export async function checkPage(req: Request, user: { userId: string; email: string }, id: unknown, picture: unknown) {
  const { solveId, ref } = await lockedQuestion(user.userId, id);
  const session = await getSession(user.userId, solveId);
  if (!session) throw new HttpError(409, "Start the live session first.");
  if (isExhausted(session)) return { live: viewOf(session), balance: null };

  let image;
  try {
    image = parseImageInput(typeof picture === "string" ? picture : "");
  } catch (err) {
    throw new HttpError(err instanceof ImageTooLargeError ? 413 : 400, err instanceof Error ? err.message : "That photo couldn't be read.");
  }

  const slot = begin("live", user.userId, user.email);
  const started = Date.now();
  let calls: CallRecord[] = [];
  try {
    await setChecking(solveId, true);
    const r = await runLiveCheck({ ...ref, image, prev: session.state, wallet: walletFor(solveId), onRead: (s) => saveState(solveId, s, "working") });
    calls = r.calls;
    const paid = r.page === "working" ? await payOnce(user.userId, solveId) : { charged: 0, balance: null };
    await saveState(solveId, r.state, r.page);
    await setChecking(solveId, false);
    const now = (await getSession(user.userId, solveId)) ?? session;
    if (r.state.done) await finishSession(user.userId, solveId, r.state, now.credits);
    await logLive(req, user.userId, solveId, started, { calls, credits: paid.charged });
    return { live: viewOf(now), balance: paid.balance };
  } catch (err) {
    await setChecking(solveId, false).catch(() => {});
    await logLive(req, user.userId, solveId, started, { calls, error: err });
    throw liveError(err, "That check didn't go through.");
  } finally {
    slot.end();
  }
}

export async function logLive(
  req: Request,
  userId: string,
  solveId: string,
  started: number,
  r: { calls?: CallRecord[]; credits?: number; error?: unknown },
) {
  const calls = r.calls ?? [];
  await logUsage({
    userId,
    kind: "live",
    solveId,
    credits: r.credits ?? 0,
    costUsd: callsCost(calls),
    calls,
    ms: Date.now() - started,
    status: !r.error ? "ok" : r.error instanceof InsufficientCreditsError || r.error instanceof StudyBudgetError ? "refused" : "failed",
    error: r.error ? (r.error instanceof Error ? r.error.message : String(r.error)) : "",
    ip: ipOf(req),
  });
}

export function liveError(err: unknown, fallback: string): HttpError {
  if (err instanceof HttpError) return err;
  if (err instanceof InsufficientCreditsError) return new HttpError(402, err.message);
  if (err instanceof StudyBudgetError) return new HttpError(409, "This live session has used up its checks.");
  if (err instanceof MissingApiKeyError) return new HttpError(503, "The server is missing its OpenRouter API key.");
  console.error("[live] failed", err);
  return new HttpError(500, fallback);
}
