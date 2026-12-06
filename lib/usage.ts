import type { CallRecord } from "./budget";
import { db } from "./db";

/**
 * One row per billable request, success or not. The admin overview and usage
 * log are queries over this table, so it must be written even when the work
 * failed — a failure that leaves no trace is the one nobody fixes.
 */
export interface UsageRow {
  userId: string | null;
  kind: "solve" | "tutor" | "practice" | "attempt" | "live";
  solveId?: string | null;
  credits?: number;
  costUsd?: number;
  calls?: CallRecord[];
  ms?: number;
  status: "ok" | "failed" | "refused";
  error?: string;
  ip?: string;
}

export async function logUsage(u: UsageRow): Promise<void> {
  try {
    await db()`
      INSERT INTO usage_events (user_id, kind, solve_id, credits, cost_usd, calls, ms, status, error, ip)
      VALUES (${u.userId}, ${u.kind}, ${u.solveId ?? null}, ${u.credits ?? 0}, ${u.costUsd ?? 0},
              ${db().json((u.calls ?? []) as never)}, ${Math.round(u.ms ?? 0)}, ${u.status},
              ${(u.error ?? "").slice(0, 500)}, ${u.ip ?? ""})`;
  } catch (err) {
    // Monitoring must never break the student's request.
    console.error("[usage] failed to log", err);
  }
}

export const callsCost = (calls: CallRecord[]) => calls.reduce((s, c) => s + c.cost, 0);
