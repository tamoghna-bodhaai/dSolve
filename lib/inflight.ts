import { cfgInt } from "./config";

/**
 * Requests running on this server right now: the admin's "live" view, and the
 * load guard. Per instance by design — see the README's note on Redis for
 * when that stops being enough.
 *
 * Solves are the expensive kind (up to a few minutes, several model calls), so
 * they get two caps: one at a time per student, and `DSOLVE_MAX_CONCURRENT`
 * per server. Tutor, practice and attempt checks are short and are only
 * tracked, not capped here (the per-student token bucket covers them).
 */

export type InflightKind = "solve" | "tutor" | "practice" | "attempt" | "live";

export interface Inflight {
  id: number;
  kind: InflightKind;
  userId: string;
  email: string;
  startedAt: number;
  stage: string;
}

const g = globalThis as unknown as { __dsolveInflight?: Map<number, Inflight>; __dsolveInflightSeq?: number };
const live = () => (g.__dsolveInflight ??= new Map());

export class BusyError extends Error {
  constructor(
    message: string,
    readonly retryAfter: number,
  ) {
    super(message);
    this.name = "BusyError";
  }
}

export function begin(kind: InflightKind, userId: string, email: string) {
  const map = live();
  if (kind === "solve") {
    const mine = [...map.values()].some((r) => r.kind === "solve" && r.userId === userId);
    if (mine) throw new BusyError("You already have a question being solved. Wait for it to finish.", 5);
    const solving = [...map.values()].filter((r) => r.kind === "solve").length;
    if (solving >= cfgInt("DSOLVE_MAX_CONCURRENT")) {
      throw new BusyError("dSolve is busy right now. Try again in a few seconds.", 10);
    }
  }
  const id = (g.__dsolveInflightSeq = (g.__dsolveInflightSeq ?? 0) + 1);
  const entry: Inflight = { id, kind, userId, email, startedAt: Date.now(), stage: "starting" };
  map.set(id, entry);
  let done = false;
  return {
    stage(s: string) {
      entry.stage = s;
    },
    end() {
      if (!done) {
        done = true;
        map.delete(id);
      }
    },
  };
}

export function snapshot(): Inflight[] {
  return [...live().values()].sort((a, b) => a.startedAt - b.startedAt);
}

/** Test seam. */
export const __resetInflight = () => live().clear();
