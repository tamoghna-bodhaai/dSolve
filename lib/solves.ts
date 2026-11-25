import { z } from "zod";
import type { SolveMeta } from "./events";
import type { ChatMessage, SolveRecord } from "./history";
import type { Tier } from "./router";
import type { Classification, Solution } from "./schemas";
import { db } from "./db";

/**
 * Saved solves, server side. Every read and write is scoped by user id in the
 * SQL itself, so an id from another account simply does not exist here.
 *
 * A try-first solve is saved `locked`: its solution stays in the row but is
 * redacted from every student-facing read until the student attempts it or
 * gives up. The admin reads it unredacted.
 */

export function newSolveId(at = Date.now()): string {
  return `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

type Row = {
  id: string;
  user_id: string;
  created_at: Date;
  source: string;
  instruction: string;
  try_first: boolean;
  locked: boolean;
  status: string;
  classification: Classification | null;
  solution: Solution | null;
  tier: Tier | null;
  meta: SolveMeta | null;
  thumb: string | null;
  thread: ChatMessage[];
  explanations: Record<string, string>;
  practice: SolveRecord["practice"];
  hint_used: boolean;
  gave_up: boolean;
  cost_usd: number;
  credits: number;
};

/**
 * What a student may see of a locked solution: the framing (restatement,
 * given, find) and the approach, which is the hint. Nothing that is working
 * or answer.
 */
function redact(s: Solution | null): Solution | null {
  if (!s) return s;
  return { ...s, steps: [], finalAnswer: "", answerChoice: null, checks: [], pitfalls: [], concepts: [] };
}

export function toRecord(r: Row, opts: { redact?: boolean } = {}): SolveRecord {
  const hide = opts.redact && r.locked;
  return {
    id: r.id,
    at: r.created_at.getTime(),
    classification: r.classification as Classification,
    solution: (hide ? redact(r.solution) : r.solution) as Solution,
    tier: r.tier,
    meta: r.meta,
    thumb: r.thumb,
    thread: r.thread,
    explanations: r.explanations,
    practice: r.practice,
    instruction: r.instruction,
    source: r.source as SolveRecord["source"],
    tryFirst: r.try_first,
    locked: r.locked,
    hintUsed: r.hint_used,
    gaveUp: r.gave_up,
  };
}

export interface NewSolve {
  id?: string;
  userId: string;
  source: "photo" | "text" | "edit" | "import";
  instruction: string;
  tryFirst: boolean;
  status: "ok" | "failed" | "no-question";
  classification: Classification | null;
  solution: Solution | null;
  tier: Tier | null;
  meta: SolveMeta | null;
  thumb: string | null;
  costUsd: number;
  credits: number;
  at?: number;
  thread?: ChatMessage[];
  explanations?: Record<string, string>;
  practice?: SolveRecord["practice"];
}

export async function insertSolve(s: NewSolve): Promise<string> {
  const sql = db();
  const id = s.id ?? newSolveId(s.at);
  await sql`
    INSERT INTO solves (id, user_id, created_at, source, instruction, try_first, locked, status,
                        classification, solution, tier, meta, thumb, thread, explanations, practice, cost_usd, credits)
    VALUES (${id}, ${s.userId}, ${new Date(s.at ?? Date.now())}, ${s.source}, ${s.instruction}, ${s.tryFirst},
            ${s.tryFirst && s.status === "ok"}, ${s.status},
            ${s.classification ? sql.json(s.classification as never) : null},
            ${s.solution ? sql.json(s.solution as never) : null},
            ${s.tier}, ${s.meta ? sql.json(s.meta as never) : null}, ${s.thumb},
            ${sql.json((s.thread ?? []) as never)}, ${sql.json((s.explanations ?? {}) as never)},
            ${sql.json((s.practice ?? []) as never)}, ${s.costUsd}, ${s.credits})
    ON CONFLICT (id) DO NOTHING`;
  return id;
}

/** The student's history list, newest first. Only finished solves with an answer. */
export async function listSolves(userId: string, limit = 500): Promise<SolveRecord[]> {
  const rows = await db()<Row[]>`
    SELECT * FROM solves
    WHERE user_id = ${userId} AND status = 'ok' AND solution IS NOT NULL
    ORDER BY created_at DESC LIMIT ${limit}`;
  return rows.map((r) => {
    const rec = toRecord(r, { redact: true });
    // The list only needs enough to render and search a row.
    return {
      ...rec,
      solution: { finalAnswer: rec.solution.finalAnswer } as Solution,
      thread: undefined,
      explanations: undefined,
      practice: undefined,
      practiceSets: rec.practice?.length ?? 0,
    };
  });
}

export async function getSolve(userId: string, id: string): Promise<SolveRecord | null> {
  const sql = db();
  const [r] = await sql<Row[]>`SELECT * FROM solves WHERE id = ${id} AND user_id = ${userId}`;
  if (!r) return null;
  const rec = toRecord(r, { redact: true });
  if (r.try_first) {
    const attempts = await sql<{ id: number; created_at: Date; verdict: string; review: unknown; credits: number }[]>`
      SELECT id, created_at, verdict, review, credits FROM attempts WHERE solve_id = ${id} ORDER BY created_at`;
    rec.attempts = attempts.map((a) => ({
      id: a.id,
      at: a.created_at.getTime(),
      verdict: a.verdict as NonNullable<SolveRecord["attempts"]>[number]["verdict"],
      review: a.review as NonNullable<SolveRecord["attempts"]>[number]["review"],
      credits: a.credits,
    }));
  }
  return rec;
}

/** Unredacted, for the admin and for server-side work (tutor, grader). */
export async function getSolveRow(id: string): Promise<Row | null> {
  const [r] = await db()<Row[]>`SELECT * FROM solves WHERE id = ${id}`;
  return r ?? null;
}

export const SolvePatchSchema = z.object({
  thread: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(20_000) }))
    .max(100)
    .optional(),
  explanations: z.record(z.string().max(40), z.string().max(20_000)).optional(),
  practice: z.array(z.unknown()).max(50).optional(),
});
export type SolvePatch = z.infer<typeof SolvePatchSchema>;

export async function patchSolve(userId: string, id: string, patch: SolvePatch): Promise<boolean> {
  const sql = db();
  const rows = await sql`
    UPDATE solves SET
      thread = COALESCE(${patch.thread ? sql.json(patch.thread as never) : null}::jsonb, thread),
      explanations = COALESCE(${patch.explanations ? sql.json(patch.explanations as never) : null}::jsonb, explanations),
      practice = COALESCE(${patch.practice ? sql.json(patch.practice as never) : null}::jsonb, practice)
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING id`;
  return rows.length > 0;
}

export async function deleteSolve(userId: string, id: string): Promise<boolean> {
  const rows = await db()`DELETE FROM solves WHERE id = ${id} AND user_id = ${userId} RETURNING id`;
  return rows.length > 0;
}

export async function deleteAllSolves(userId: string): Promise<number> {
  const rows = await db()`DELETE FROM solves WHERE user_id = ${userId} RETURNING id`;
  return rows.length;
}

/** Try-first bookkeeping. */
export async function markSolve(
  userId: string,
  id: string,
  change: { unlock?: boolean; hintUsed?: boolean; gaveUp?: boolean },
): Promise<boolean> {
  const rows = await db()`
    UPDATE solves SET
      locked = CASE WHEN ${!!change.unlock} THEN false ELSE locked END,
      hint_used = hint_used OR ${!!change.hintUsed},
      gave_up = gave_up OR ${!!change.gaveUp}
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING id`;
  return rows.length > 0;
}

/** A record as the browser's IndexedDB held it, for the one-time import. */
export const ImportRecordSchema = z.object({
  id: z.string().max(40),
  at: z.number(),
  classification: z.record(z.string(), z.unknown()),
  solution: z.record(z.string(), z.unknown()),
  tier: z.enum(["fast", "standard", "hard"]).nullable(),
  meta: z.record(z.string(), z.unknown()).nullable(),
  thumb: z.string().max(400_000).nullable(),
  thread: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string() })).optional(),
  explanations: z.record(z.string(), z.string()).optional(),
  practice: z.array(z.unknown()).optional(),
});
