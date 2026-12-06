/**
 * The per-answer spending ledger.
 *
 * Every model call made for one answer — intake, solver, checker, diagrams,
 * any escalation — draws from one `Budget`. A call reserves its worst-case
 * cost before it starts and settles to the real cost when it finishes, so
 * calls running in parallel (the diagram agents) can never jointly overspend.
 *
 * The cap is `DSOLVE_BUDGET_USD` per question, default $0.05. A photo of N
 * questions is N answers' worth of work and gets N times the cap, up to
 * `DSOLVE_MAX_QUESTIONS` (default 4) so one photo cannot run away with cost.
 */

import { cfg } from "./config";

export const DEFAULT_BUDGET_USD = 0.05;

export function budgetCap(): number {
  const raw = cfg("DSOLVE_BUDGET_USD", "");
  if (!raw) return DEFAULT_BUDGET_USD;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    console.warn(`[dsolve] ignoring DSOLVE_BUDGET_USD="${raw}"; using $${DEFAULT_BUDGET_USD}`);
    return DEFAULT_BUDGET_USD;
  }
  return n;
}

export const DEFAULT_MAX_QUESTIONS = 4;

export function maxBilledQuestions(): number {
  const n = Number(cfg("DSOLVE_MAX_QUESTIONS", ""));
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_MAX_QUESTIONS;
}

export type CallRole = "intake" | "solver" | "checker" | "diagram" | "tutor" | "practice" | "grader" | "live";

/** One model call, as recorded on the ledger and reported in `done`. */
export interface CallRecord {
  role: CallRole;
  model: string;
  ms: number;
  inputTokens?: number;
  outputTokens?: number;
  /** USD. */
  cost: number;
  /**
   * True when OpenRouter did not report a cost and the figure was computed
   * from token counts and `lib/models.ts` — or, for an aborted call, is the
   * reservation itself.
   */
  estimated: boolean;
  /** Set when the call failed; its cost was still spent. */
  failed?: string;
}

export interface Reservation {
  readonly usd: number;
  settled: boolean;
}

export class Budget {
  private spentUsd = 0;
  private reservedUsd = 0;
  readonly calls: CallRecord[] = [];

  private capUsd: number;

  constructor(cap: number = budgetCap()) {
    this.capUsd = cap;
  }

  get cap() {
    return this.capUsd;
  }

  /**
   * Scales a per-question cap to the questions found in the photo. Called
   * once, after intake, before anything is reserved against the cap.
   */
  forQuestions(questionCount: number) {
    const n = Math.min(Math.max(1, Math.round(questionCount)), maxBilledQuestions());
    this.capUsd *= n;
    return n;
  }

  get spent() {
    return this.spentUsd;
  }

  /** What is neither spent nor promised to an in-flight call. */
  get remaining() {
    return Math.max(0, this.capUsd - this.spentUsd - this.reservedUsd);
  }

  /** Holds `usd` for a call about to start. Null when it does not fit. */
  reserve(usd: number): Reservation | null {
    if (usd > this.remaining + 1e-9) return null;
    this.reservedUsd += usd;
    return { usd, settled: false };
  }

  /** Releases a reservation and books what the call really cost. */
  settle(r: Reservation, call: CallRecord) {
    if (!r.settled) {
      r.settled = true;
      this.reservedUsd = Math.max(0, this.reservedUsd - r.usd);
    }
    this.spentUsd += call.cost;
    this.calls.push(call);
  }

  /** Books a call that ran without a reservation (the intake pass). */
  record(call: CallRecord) {
    this.spentUsd += call.cost;
    this.calls.push(call);
  }
}
