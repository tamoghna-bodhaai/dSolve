import type { CallRecord } from "./budget";
import type { Classification, Solution, Visual } from "./schemas";
import type { Tier } from "./router";

/**
 * The wire protocol between `app/api/solve/route.ts` and the browser.
 *
 * One JSON object per line (NDJSON). Chosen over the AI SDK's UI-message
 * transport because this is not a chat: the client needs exactly one
 * classification, a stream of increasingly-complete solution objects, and a
 * terminator. A discriminated union on `t` keeps that explicit and typed on
 * both ends.
 */

/** A solution as it arrives: every field may still be missing or half-written. */
export type PartialSolution = Partial<{
  restatement: string;
  given: string[];
  find: string;
  approach: string;
  steps: unknown[];
  finalAnswer: string;
  answerChoice: string | null;
  checks: string[];
  pitfalls: string[];
  concepts: { name?: string; statement?: string }[];
}>;

/** The outcome of the independent cross-check of the final answer. */
export interface CheckResult {
  /**
   * agreed — a second model reached the same answer.
   * disagreed — it did not, and there was no budget (or no confidence) to re-solve.
   * resolved — it did not, so a stronger model re-solved; the shown answer is the re-solve.
   * skipped — not a single-answer question, a hard-tier solve, or the check failed to run.
   */
  status: "agreed" | "disagreed" | "resolved" | "skipped";
  note: string;
}

export interface SolveMeta {
  tier: Tier | null;
  reason: string;
  classifierModel: string;
  solverModel: string | null;
  /** Set when an earlier solver attempt failed (bad output or a failed cross-check). */
  escalatedFrom: string | null;
  classifyMs: number;
  solveMs: number;
  totalMs: number;
  /*
   * The fields below were added with the budgeted pipeline; records saved
   * before it lack them, so every reader must treat them as optional.
   */
  /** USD actually spent on this answer, across every call. */
  costUsd?: number;
  /** The per-answer cap in force. */
  budgetUsd?: number;
  /** Every model call made for this answer, in completion order. */
  calls?: CallRecord[];
  check?: CheckResult | null;
}

export type SolveEvent =
  | { t: "classification"; classification: Classification; tier: Tier | null; reason: string }
  /** No question in the image: the stream ends here, pass 2 never runs. */
  | { t: "no-question"; message: string }
  /** Steps may carry a `diagram` request whose drawing arrives later as `visual`. */
  | { t: "partial"; solution: PartialSolution }
  /** A diagram agent finished the diagram for step `step` (0-based). */
  | { t: "visual"; step: number; visual: Visual }
  /** The diagram for `step` could not be drawn; the step's prose stands alone. */
  | { t: "visual-failed"; step: number }
  | { t: "check"; check: CheckResult }
  /** Discard the draft and any diagrams: a new solver attempt is starting. */
  | { t: "restart"; reason: string }
  | { t: "solution"; solution: Solution }
  | { t: "done"; meta: SolveMeta }
  /** The server saved the solve under this id (it is the student's history entry). */
  | { t: "saved"; id: string }
  /** Credits were charged or refunded; `balance` is what is left. */
  | { t: "credits"; balance: number; charged: number }
  /** Try-first: the solution is ready but withheld until the student attempts it. */
  | { t: "locked"; id: string }
  /** Try-first: coarse progress while the (withheld) solution is being written. */
  | { t: "progress"; stage: "solving" | "checking" | "ready" }
  | { t: "error"; message: string; retryable: boolean };

export const encodeEvent = (e: SolveEvent) => `${JSON.stringify(e)}\n`;

/**
 * Reads an NDJSON body, tolerating chunk boundaries that fall mid-line.
 * A trailing partial line is discarded — the server always ends with a
 * complete `done` or `error` event, so anything unterminated is a dropped
 * connection rather than data worth salvaging.
 */
export async function* readEvents(
  body: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<SolveEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const onAbort = () => void reader.cancel().catch(() => {});
  signal?.addEventListener("abort", onAbort);

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          yield JSON.parse(line) as SolveEvent;
        } catch {
          // A malformed line is unrecoverable but not worth killing the stream
          // over; later events may still be well-formed.
        }
      }
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }
}
