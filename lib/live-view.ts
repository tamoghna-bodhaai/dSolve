import type { LiveTurn } from "./live";

export type PageState = "working" | "blank" | "unreadable" | "off-topic";

/** A live session as the browser sees it. */
export interface LiveView {
  lines: string[];
  /** Index of the line marked wrong. */
  wrong: number | null;
  /** First line not yet ruled on. */
  unsure: number | null;
  done: boolean;
  thread: LiveTurn[];
  paid: boolean;
  /** The session's spend cap is reached; continuing costs credits again. */
  exhausted: boolean;
  /** What the last picture showed. */
  page: PageState | null;
  /** A phone is connected as the camera. */
  phone: boolean;
  /** A picture is being read right now. */
  checking: boolean;
}

/** Why the tutor spoke without being asked. */
export type Nudge = "mistake" | "stuck";

/** What a nudge is about, so the same thing is never said twice. Null when there is nothing to say. */
export function nudgeKey(v: Pick<LiveView, "lines" | "wrong">, why: Nudge): string | null {
  if (why === "mistake") return v.wrong === null ? null : (v.lines[v.wrong] ?? null);
  return `${v.lines.length}:${v.lines[v.lines.length - 1] ?? ""}`;
}

/** An unasked hint leaves the screen once the student has moved past it. */
export function isCurrent(v: Pick<LiveView, "lines" | "wrong">, t: LiveTurn): boolean {
  return !t.nudge || (t.nudge === "mistake" ? v.wrong !== null : t.about === nudgeKey(v, "stuck"));
}

/** The one-line status, for the laptop and the phone alike. */
export function statusOf(v: Pick<LiveView, "wrong" | "unsure" | "page"> & { count: number }, checking: boolean): string {
  if (v.page === "unreadable") return "I can't read the page. Move closer or add some light.";
  if (v.page === "off-topic") return "That doesn't look like this question.";
  if (v.wrong !== null) return `Look again at line ${v.wrong + 1}.`;
  if (!v.count) return checking ? "Reading your page…" : "Ready when you are. Start writing.";
  if (v.unsure !== null && checking) return `Checking line ${v.unsure + 1}…`;
  if (v.unsure !== null) return `Not sure about line ${v.unsure + 1}. Double-check it.`;
  return "Good so far. Keep going.";
}

export type LineMark = "ok" | "wrong" | "none";

/** Lines after a mistake inherit it, so only lines before one earn a tick. */
export function markOf(v: Pick<LiveView, "wrong" | "unsure">, i: number): LineMark {
  if (i === v.wrong) return "wrong";
  return i < Math.min(v.wrong ?? Infinity, v.unsure ?? Infinity) ? "ok" : "none";
}
