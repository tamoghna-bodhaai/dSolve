/**
 * Every tunable the admin panel can change, and how a value is resolved.
 *
 * Resolution order: an admin override (stored in Postgres, loaded by
 * `lib/settings.ts`) beats the environment variable of the same name, which
 * beats the default written here. Keys ARE the env var names, so an existing
 * `.env.local` keeps working and the panel only ever layers on top of it.
 *
 * This module is pure and client-safe: the router, the budget and the admin UI
 * all read the same registry. Only `lib/settings.ts` touches the database.
 */

export type SettingKind = "model" | "usd" | "int" | "bool";

export interface SettingDef {
  key: string;
  label: string;
  group: SettingGroup;
  kind: SettingKind;
  default: string;
  help: string;
}

export const SETTING_GROUPS = ["Credits", "Limits", "Models"] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

const def = (
  group: SettingGroup,
  kind: SettingKind,
  key: string,
  dflt: string,
  label: string,
  help: string,
): SettingDef => ({ group, kind, key, default: dflt, label, help });

export const SETTINGS: SettingDef[] = [
  def("Credits", "int", "DSOLVE_PRICE_SOLVE", "1", "Solve, per question", "Charged after intake counts the questions; refunded if the solve fails."),
  def("Credits", "int", "DSOLVE_PRICE_ATTEMPT", "1", "Try-first check", "Reviewing one photo of the student's own working. Unreadable photos are refunded."),
  def("Credits", "int", "DSOLVE_PRICE_PRACTICE", "1", "Practice set", "One generated set of up to five questions."),
  def("Credits", "int", "DSOLVE_PRICE_TUTOR", "0", "Tutor reply", "One step explanation or follow-up answer. 0 makes doubts free."),
  def("Credits", "int", "DSOLVE_PRICE_LIVE", "2", "Live session", "Taken on the first readable check or hint. Paid again to continue past the session's spend cap."),
  def("Credits", "int", "DSOLVE_DEFAULT_CREDITS", "20", "New student credits", "Pre-filled when creating a student."),

  def("Limits", "usd", "DSOLVE_BUDGET_USD", "0.05", "Spend cap per question (USD)", "Every model call for one question draws from this."),
  def("Limits", "int", "DSOLVE_MAX_QUESTIONS", "4", "Max questions per photo", "More than this and only the first N are solved."),
  def("Limits", "usd", "DSOLVE_TUTOR_BUDGET_USD", "0.01", "Spend cap per tutor reply (USD)", ""),
  def("Limits", "usd", "DSOLVE_PRACTICE_BUDGET_USD", "0.06", "Spend cap per practice set (USD)", ""),
  def("Limits", "usd", "DSOLVE_GRADER_BUDGET_USD", "0.03", "Spend cap per try-first check (USD)", ""),
  def("Limits", "usd", "DSOLVE_LIVE_BUDGET_USD", "0.05", "Spend cap per live session (USD)", "Checks, confirmations and hints all draw on it. Values under 0.03 count as 0.03."),
  def("Limits", "int", "DSOLVE_RATE_BURST", "5", "Requests per student, burst", "Token-bucket size."),
  def("Limits", "int", "DSOLVE_RATE_PER_MINUTE", "10", "Requests per student, per minute", "Token-bucket refill."),
  def("Limits", "int", "DSOLVE_MAX_CONCURRENT", "20", "Concurrent solves per server", "Above this, new solves get a 'busy, retry' answer."),

  def("Models", "model", "DSOLVE_MODEL_CLASSIFIER", "google/gemini-3.1-flash-lite", "Intake (vision)", "Transcribes and tags the photo."),
  def("Models", "model", "DSOLVE_MODEL_FAST", "google/gemini-3.8-flash", "Solver · fast", ""),
  def("Models", "model", "DSOLVE_MODEL_FAST_FALLBACK", "z-ai/glm-5.3-flashx", "Solver · fast fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_STANDARD", "google/gemini-3.8-flash", "Solver · standard", ""),
  def("Models", "model", "DSOLVE_MODEL_STANDARD_FALLBACK", "z-ai/glm-5.3-flashx", "Solver · standard fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_HARD", "google/gemini-3.8-flash", "Solver · hard", ""),
  def("Models", "model", "DSOLVE_MODEL_HARD_FALLBACK", "z-ai/glm-5.3-flashx", "Solver · hard fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_ESCALATE", "google/gemini-3.8-flash", "Re-solve after a failed check", ""),
  def("Models", "model", "DSOLVE_MODEL_ESCALATE_FALLBACK", "z-ai/glm-5.3-flashx", "Re-solve fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_CHECKER", "google/gemini-3.1-flash-lite", "Answer checker", "Independently re-derives MCQ / numerical answers."),
  def("Models", "model", "DSOLVE_MODEL_DIAGRAM", "google/gemini-3.1-flash-lite", "Diagrams", ""),
  def("Models", "model", "DSOLVE_MODEL_DIAGRAM_FALLBACK", "z-ai/glm-5.3-flashx", "Diagrams fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_TUTOR", "google/gemini-3.8-flash", "Tutor", "Step explanations and follow-up doubts."),
  def("Models", "model", "DSOLVE_MODEL_TUTOR_FALLBACK", "z-ai/glm-5.3-flashx", "Tutor fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_PRACTICE", "google/gemini-3.8-flash", "Practice sets", ""),
  def("Models", "model", "DSOLVE_MODEL_PRACTICE_FALLBACK", "z-ai/glm-5.3-flashx", "Practice fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_GRADER", "google/gemini-3.8-flash", "Try-first grader (vision)", "Reads the student's handwritten working."),
  def("Models", "model", "DSOLVE_MODEL_GRADER_FALLBACK", "z-ai/glm-5.3-flashx", "Grader fallback", ""),
  def("Models", "model", "DSOLVE_MODEL_LIVE", "openai/gpt-6-luna", "Live tutor", "Judges the student's lines in a live session and writes hints."),
  def("Models", "model", "DSOLVE_MODEL_LIVE_READER", "google/gemini-3.1-flash-lite", "Live reader (vision)", "Transcribes the page every few seconds of a live session."),
];

export const SETTING_BY_KEY = new Map(SETTINGS.map((s) => [s.key, s]));

/* ------------------------------------------------------------- resolution */

const g = globalThis as unknown as { __dsolveOverrides?: Map<string, string> };

/** Admin overrides currently in force. Replaced wholesale by `lib/settings.ts`. */
export function setOverrides(values: Record<string, string>) {
  g.__dsolveOverrides = new Map(Object.entries(values));
}

export function overrides(): ReadonlyMap<string, string> {
  return g.__dsolveOverrides ?? new Map();
}

/** Where a value came from, for the admin panel. */
export type SettingSource = "admin" | "env" | "default";

export function resolve(key: string, fallback?: string): { value: string; source: SettingSource } {
  const o = overrides().get(key)?.trim();
  if (o) return { value: o, source: "admin" };
  const e = process.env[key]?.trim();
  if (e) return { value: e, source: "env" };
  return { value: fallback ?? SETTING_BY_KEY.get(key)?.default ?? "", source: "default" };
}

/** A string setting (model ids). */
export const cfg = (key: string, fallback?: string) => resolve(key, fallback).value;

/** A positive number; anything unusable falls back to the default. */
export function cfgUsd(key: string, fallback?: number): number {
  const n = Number(cfg(key));
  if (Number.isFinite(n) && n > 0) return n;
  return fallback ?? Number(SETTING_BY_KEY.get(key)?.default ?? 0);
}

/** A non-negative integer; anything unusable falls back to the default. */
export function cfgInt(key: string, fallback?: number): number {
  const n = Number(cfg(key));
  if (Number.isInteger(n) && n >= 0) return n;
  return fallback ?? Number(SETTING_BY_KEY.get(key)?.default ?? 0);
}

/**
 * Validates one admin-entered value. Returns the cleaned value, or an error
 * message for the form. `knownModels` is the priced table: an unpriced model
 * would be planned at the pessimistic fallback price and starve every call.
 */
export function validateSetting(
  key: string,
  raw: string,
  knownModels: ReadonlySet<string>,
): { ok: true; value: string } | { ok: false; error: string } {
  const d = SETTING_BY_KEY.get(key);
  if (!d) return { ok: false, error: "Unknown setting." };
  const v = raw.trim();
  switch (d.kind) {
    case "model":
      return knownModels.has(v)
        ? { ok: true, value: v }
        : { ok: false, error: "Not a priced model. Add it to lib/models.ts first." };
    case "usd": {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 && n <= 5
        ? { ok: true, value: String(n) }
        : { ok: false, error: "A dollar amount above 0 and at most 5." };
    }
    case "int": {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 && n <= 100_000
        ? { ok: true, value: String(n) }
        : { ok: false, error: "A whole number, 0 or more." };
    }
    case "bool":
      return v === "true" || v === "false" ? { ok: true, value: v } : { ok: false, error: "true or false." };
  }
}
