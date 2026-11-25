"use client";

import { redirectToLogin } from "./account";
import type { SolveMeta } from "./events";
import type { SavedPracticeSet } from "./practice";
import type { Tier } from "./router";
import type { Classification, Solution } from "./schemas";

/**
 * Saved solutions.
 *
 * The record is the whole solve, not a summary: the full classification, the
 * full solution, the routing metadata and a thumbnail of the original photo.
 * Reopening a saved solve should be indistinguishable from having just solved
 * it, which the earlier summary-only version could not manage — it had to
 * invent a difficulty and a question type on the way back in.
 *
 * Stored on the server per account (see `lib/solves.ts` and `/api/solves`),
 * so history follows the student to any device. The pure helpers here are
 * shared by the server; the functions under "stored parts" are the browser's
 * API client. `lib/local-history.ts` reads what older versions kept in
 * IndexedDB, for the one-time import.
 */

export const LEGACY_KEY = "dsolve.history.v1";

export interface SolveRecord {
  id: string;
  /** Epoch ms. Also the sort index in IndexedDB. */
  at: number;
  classification: Classification;
  solution: Solution;
  tier: Tier | null;
  meta: SolveMeta | null;
  /** Small JPEG data URL of the question photo. Null for migrated entries. */
  thumb: string | null;
  /*
   * Study work done after the solve. Absent on records from before it existed.
   */
  /** The follow-up conversation under the solution. */
  thread?: ChatMessage[];
  /** Step explanations, keyed `${stepIndex}:${depth}`. */
  explanations?: Record<string, string>;
  /** Practice sets generated from this question, oldest first. */
  practice?: SavedPracticeSet[];
  /** How many practice sets exist, on list rows where `practice` itself is left out. */
  practiceSets?: number;
  /*
   * Server-side fields. Absent on records that never left the browser.
   */
  /** What the student told intake ("only Q3 and Q5"). */
  instruction?: string;
  source?: "photo" | "text" | "edit" | "import";
  /** Try-first: the solution is withheld until `locked` clears. */
  tryFirst?: boolean;
  locked?: boolean;
  hintUsed?: boolean;
  gaveUp?: boolean;
  /** Try-first: the student's marked attempts, oldest first. */
  attempts?: AttemptView[];
}

export interface AttemptView {
  id: number;
  at: number;
  verdict: "correct" | "partial" | "incorrect" | "unreadable" | "off-topic";
  review: import("./attempt").AttemptReview;
  credits: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function newId(at = Date.now()): string {
  return `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/* ---------------------------------------------------------------- pure parts */
/* Separated out so the list, search and grouping logic is unit-testable
   without an IndexedDB implementation in the test environment. */

/** One line of plain text for a record, for lists and search. */
export function titleOf(r: SolveRecord): string {
  const topic = r.classification.topic?.trim();
  if (topic) return topic[0].toUpperCase() + topic.slice(1);

  const text = (r.classification.questionText ?? "")
    .replace(/\$\$?/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, 80) || "Untitled question";
}

export function matchesQuery(r: SolveRecord, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    r.classification.topic,
    r.classification.subject,
    r.classification.level,
    r.classification.questionText,
    r.solution.finalAnswer,
  ]
    .join(" ")
    .toLowerCase();
  // Every whitespace-separated term must appear: typing two words narrows.
  return q.split(/\s+/).every((term) => haystack.includes(term));
}

/** "Today" / "Yesterday" / "12 November" / "12 November 2025". */
export function dayLabel(at: number, now = Date.now()): string {
  const d = new Date(at);
  const startOf = (t: number) => {
    const x = new Date(t);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  };
  const days = Math.round((startOf(now) - startOf(at)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });

  const sameYear = new Date(now).getFullYear() === d.getFullYear();
  return d.toLocaleDateString(
    undefined,
    sameYear ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" },
  );
}

export interface DayGroup {
  label: string;
  items: SolveRecord[];
}

/** Groups an already-newest-first list into day buckets, order preserved. */
export function groupByDay(records: SolveRecord[], now = Date.now()): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const r of records) {
    const label = dayLabel(r.at, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(r);
    else groups.push({ label, items: [r] });
  }
  return groups;
}

/**
 * Reads the pre-IndexedDB localStorage format.
 *
 * Those entries carry no photo and only a slice of the classification, so the
 * missing fields are filled with values that read as "unknown" rather than as
 * data: difficulty 0 renders an empty difficulty meter instead of a wrong one.
 */
export function parseLegacy(raw: string | null): SolveRecord[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const out: SolveRecord[] = [];
  for (const e of parsed) {
    if (!e || typeof e !== "object") continue;
    const old = e as Record<string, unknown>;
    if (!old.solution || typeof old.solution !== "object") continue;

    const at = typeof old.at === "number" ? old.at : Date.now();
    out.push({
      id: typeof old.id === "string" ? old.id : newId(at),
      at,
      classification: {
        subject: (old.subject as Classification["subject"]) ?? "other",
        topic: typeof old.topic === "string" ? old.topic : "",
        level: (old.level as Classification["level"]) ?? "board",
        difficulty: 0,
        questionType: "subjective",
        questionText: typeof old.questionText === "string" ? old.questionText : "",
        options: [],
        multipleQuestions: false,
        questionCount: 1,
        imageIssues: [],
        confidence: 0,
        needsVisual: false,
        visualTypes: [],
        selection: [],
      },
      solution: old.solution as Solution,
      tier: null,
      meta: null,
      thumb: null,
    });
  }
  return out;
}

/* ------------------------------------------------------------- stored parts */

export class SignedOutError extends Error {
  constructor() {
    super("Please sign in again.");
    this.name = "SignedOutError";
  }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (res.status === 401) {
    redirectToLogin();
    throw new SignedOutError();
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed (${res.status}).`);
  }
  return (await res.json()) as T;
}

/** Newest first. Light records: the solution carries only its final answer. */
export async function listSolves(limit = 0): Promise<SolveRecord[]> {
  const { solves } = await api<{ solves: SolveRecord[] }>(`/api/solves${limit ? `?limit=${limit}` : ""}`);
  return solves;
}

export async function getSolve(id: string): Promise<SolveRecord | null> {
  try {
    const { solve } = await api<{ solve: SolveRecord }>(`/api/solves/${encodeURIComponent(id)}`);
    return solve;
  } catch (err) {
    if (err instanceof SignedOutError) throw err;
    return null;
  }
}

/**
 * Merges study state into a saved record. Writes are serialised per record so
 * two quick patches (an explanation finishing while a practice answer is
 * marked) arrive in order.
 */
const patchQueue = new Map<string, Promise<unknown>>();
export function patchSolve(
  id: string,
  patch: Partial<Pick<SolveRecord, "thread" | "explanations" | "practice">>,
): Promise<unknown> {
  const prev = patchQueue.get(id) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(() => api(`/api/solves/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) }));
  patchQueue.set(id, next);
  return next;
}

export async function deleteSolve(id: string): Promise<void> {
  await api(`/api/solves/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function clearSolves(): Promise<void> {
  await api(`/api/solves`, { method: "DELETE" });
}

/** Try-first: reveal the hint, or give up and unlock the solution. */
export async function tryFirstAction(id: string, action: "hint" | "give-up"): Promise<SolveRecord> {
  const { solve } = await api<{ solve: SolveRecord }>(`/api/solves/${encodeURIComponent(id)}/unlock`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
  return solve;
}
