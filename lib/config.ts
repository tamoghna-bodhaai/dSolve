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

export type SettingKind =
  | "model" // one priced model id
  | "models" // an ordered fallback list: comma-separated ids, or "none"
  | "effort" // a reasoning effort level
  | "usd"
  | "int"
  | "ratio" // a number in [0, 1]
  | "bool"
  | "catalog"; // the model price table, as JSON (see lib/models.ts)

export interface SettingDef {
  key: string;
  label: string;
  group: SettingGroup;
  kind: SettingKind;
  default: string;
  help: string;
}

/**
 * "General" groups are business rules; the "LLM ·" groups each cover one place
 * a model is called, holding everything that shapes that call: the model, its
 * fallbacks, its token limits and reasoning, and its spend cap.
 */
export const SETTING_GROUPS = [
  "Credits",
  "Limits",
  "LLM · Intake",
  "LLM · Solver",
  "LLM · Checker",
  "LLM · Diagrams",
  "LLM · Tutor",
  "LLM · Practice",
  "LLM · Grader",
  "Model catalogue",
] as const;
export type SettingGroup = (typeof SETTING_GROUPS)[number];

/** OpenRouter's `reasoning.effort` values. "none" turns reasoning off. */
export const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh"] as const;
export type Effort = (typeof EFFORTS)[number];

const def = (
  group: SettingGroup,
  kind: SettingKind,
  key: string,
  dflt: string,
  label: string,
  help: string,
): SettingDef => ({ group, kind, key, default: dflt, label, help });

const FLASH = "google/gemini-3.8-flash";
const LITE = "google/gemini-3.1-flash-lite";
const GLMX = "z-ai/glm-5.3-flashx";

export const SETTINGS: SettingDef[] = [
  def("Credits", "int", "DSOLVE_PRICE_SOLVE", "1", "Solve, per question", "Charged after intake counts the questions; refunded if the solve fails."),
  def("Credits", "int", "DSOLVE_PRICE_ATTEMPT", "1", "Try-first check", "Reviewing one photo of the student's own working. Unreadable photos are refunded."),
  def("Credits", "int", "DSOLVE_PRICE_PRACTICE", "1", "Practice set", "One generated set of up to five questions."),
  def("Credits", "int", "DSOLVE_PRICE_TUTOR", "0", "Tutor reply", "One step explanation or follow-up answer. 0 makes doubts free."),
  def("Credits", "int", "DSOLVE_DEFAULT_CREDITS", "20", "Credits granted on sign-up", "Given once, when a student first signs in."),

  def("Limits", "usd", "DSOLVE_BUDGET_USD", "0.05", "Spend cap per question (USD)", "Every model call for one question (intake, solver, checker, diagrams, re-solve) draws from this."),
  def("Limits", "int", "DSOLVE_MAX_QUESTIONS", "4", "Max questions per photo", "More than this and only the first N are solved."),
  def("Limits", "int", "DSOLVE_RATE_BURST", "5", "Requests per student, burst", "Token-bucket size."),
  def("Limits", "int", "DSOLVE_RATE_PER_MINUTE", "10", "Requests per student, per minute", "Token-bucket refill."),
  def("Limits", "int", "DSOLVE_MAX_CONCURRENT", "20", "Concurrent solves per server", "Above this, new solves get a 'busy, retry' answer."),

  def("LLM · Intake", "model", "DSOLVE_MODEL_CLASSIFIER", LITE, "Model (vision)", "Transcribes and tags the photo. Must accept images."),
  def("LLM · Intake", "effort", "DSOLVE_INTAKE_EFFORT", "low", "Reasoning effort", ""),
  def("LLM · Intake", "int", "DSOLVE_INTAKE_MAX_OUTPUT", "4000", "Max output tokens", "A transcription plus tags is well under this."),

  def("LLM · Solver", "model", "DSOLVE_MODEL_FAST", FLASH, "Fast tier · model", "Easy questions (difficulty 1–2)."),
  def("LLM · Solver", "models", "DSOLVE_MODEL_FAST_FALLBACK", GLMX, "Fast tier · fallbacks", ""),
  def("LLM · Solver", "int", "DSOLVE_FAST_REASONING", "2000", "Fast tier · reasoning tokens", "Ceiling; the budget may grant fewer. Scales with the number of questions."),
  def("LLM · Solver", "usd", "DSOLVE_FAST_TARGET_USD", "0.02", "Fast tier · target spend (USD)", "Leaves room to re-solve after a failed check."),
  def("LLM · Solver", "model", "DSOLVE_MODEL_STANDARD", FLASH, "Standard tier · model", "Difficulty 3, proofs and derivations."),
  def("LLM · Solver", "models", "DSOLVE_MODEL_STANDARD_FALLBACK", GLMX, "Standard tier · fallbacks", ""),
  def("LLM · Solver", "int", "DSOLVE_STANDARD_REASONING", "8000", "Standard tier · reasoning tokens", ""),
  def("LLM · Solver", "usd", "DSOLVE_STANDARD_TARGET_USD", "0.03", "Standard tier · target spend (USD)", ""),
  def("LLM · Solver", "model", "DSOLVE_MODEL_HARD", FLASH, "Hard tier · model", "Difficulty 4–5 and JEE Advanced. Not cross-checked."),
  def("LLM · Solver", "models", "DSOLVE_MODEL_HARD_FALLBACK", GLMX, "Hard tier · fallbacks", ""),
  def("LLM · Solver", "int", "DSOLVE_HARD_REASONING", "12000", "Hard tier · reasoning tokens", ""),
  def("LLM · Solver", "model", "DSOLVE_MODEL_ESCALATE", FLASH, "Re-solve · model", "Runs when the checker confidently disagrees."),
  def("LLM · Solver", "models", "DSOLVE_MODEL_ESCALATE_FALLBACK", GLMX, "Re-solve · fallbacks", "Keep these no pricier than the model: every candidate gets the same max_tokens."),
  def("LLM · Solver", "int", "DSOLVE_ESCALATE_REASONING", "10000", "Re-solve · reasoning tokens", ""),

  def("LLM · Checker", "model", "DSOLVE_MODEL_CHECKER", LITE, "Model", "Independently re-derives MCQ / numerical answers from the transcript."),
  def("LLM · Checker", "int", "DSOLVE_CHECK_REASONING", "3000", "Reasoning tokens", ""),
  def("LLM · Checker", "int", "DSOLVE_CHECK_MAX_OUTPUT", "4000", "Max output tokens", "Includes the reasoning tokens."),
  def("LLM · Checker", "ratio", "DSOLVE_CHECK_MIN_CONFIDENCE", "0.6", "Min confidence to act on", "A disagreement below this is reported but does not trigger a re-solve."),

  def("LLM · Diagrams", "model", "DSOLVE_MODEL_DIAGRAM", LITE, "Model", "Draws one diagram from the solver's brief."),
  def("LLM · Diagrams", "models", "DSOLVE_MODEL_DIAGRAM_FALLBACK", GLMX, "Fallbacks", ""),
  def("LLM · Diagrams", "int", "DSOLVE_DIAGRAM_REASONING", "600", "Reasoning tokens", ""),
  def("LLM · Diagrams", "int", "DSOLVE_DIAGRAM_MAX_OUTPUT", "3000", "Max output tokens", "Reserved per diagram; actual spend settles lower."),
  def("LLM · Diagrams", "int", "DSOLVE_MAX_DIAGRAMS", "3", "Max diagrams per question", "0 turns diagrams off."),
  def("LLM · Diagrams", "int", "DSOLVE_MAX_DIAGRAMS_HARD", "2", "Max diagrams per question, hard tier", "Fewer, so the solver keeps more of the budget."),
  def("LLM · Diagrams", "int", "DSOLVE_MAX_DIAGRAMS_PER_PHOTO", "6", "Max diagrams per photo", ""),

  def("LLM · Tutor", "model", "DSOLVE_MODEL_TUTOR", FLASH, "Model", "Step explanations and follow-up doubts."),
  def("LLM · Tutor", "models", "DSOLVE_MODEL_TUTOR_FALLBACK", GLMX, "Fallbacks", ""),
  def("LLM · Tutor", "int", "DSOLVE_TUTOR_REASONING", "1500", "Reasoning tokens", "0 turns reasoning off."),
  def("LLM · Tutor", "int", "DSOLVE_TUTOR_OUTPUT", "1200", "Reply tokens", "Visible output, on top of reasoning."),
  def("LLM · Tutor", "usd", "DSOLVE_TUTOR_BUDGET_USD", "0.01", "Spend cap per reply (USD)", ""),

  def("LLM · Practice", "model", "DSOLVE_MODEL_PRACTICE", FLASH, "Model", "Writes practice questions with worked solutions and keys."),
  def("LLM · Practice", "models", "DSOLVE_MODEL_PRACTICE_FALLBACK", GLMX, "Fallbacks", ""),
  def("LLM · Practice", "effort", "DSOLVE_PRACTICE_EFFORT", "low", "Reasoning effort", "Heavy hidden thinking has run past the cap and cut sets off mid-JSON."),
  def("LLM · Practice", "int", "DSOLVE_PRACTICE_OUTPUT_PER_QUESTION", "1100", "Output tokens per question", "A question with its worked solution."),
  def("LLM · Practice", "int", "DSOLVE_PRACTICE_OUTPUT_BASE", "600", "Output tokens per set", "Fixed overhead on top of the per-question share."),
  def("LLM · Practice", "int", "DSOLVE_PRACTICE_REASONING", "20000", "Reasoning headroom tokens", "Whatever the cap allows beyond visible output, up to this."),
  def("LLM · Practice", "usd", "DSOLVE_PRACTICE_BUDGET_USD", "0.06", "Spend cap per set of 5 (USD)", "Larger sets scale it (10 questions → 2×)."),

  def("LLM · Grader", "model", "DSOLVE_MODEL_GRADER", FLASH, "Model (vision)", "Reads the student's handwritten working. Must accept images."),
  def("LLM · Grader", "models", "DSOLVE_MODEL_GRADER_FALLBACK", GLMX, "Fallbacks", ""),
  def("LLM · Grader", "int", "DSOLVE_GRADER_REASONING", "4000", "Reasoning tokens", ""),
  def("LLM · Grader", "int", "DSOLVE_GRADER_OUTPUT", "1400", "Review tokens", "Visible output, on top of reasoning."),
  def("LLM · Grader", "usd", "DSOLVE_GRADER_BUDGET_USD", "0.03", "Spend cap per check (USD)", ""),

  // "" means the built-in table in lib/models.ts.
  def("Model catalogue", "catalog", "DSOLVE_MODEL_CATALOG", "", "Model prices", "Every model the app may route to, with its price. The budget planner trusts these numbers."),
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

/** A number in [0, 1]; anything unusable falls back to the default. */
export function cfgRatio(key: string, fallback?: number): number {
  const n = Number(cfg(key));
  if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
  return fallback ?? Number(SETTING_BY_KEY.get(key)?.default ?? 0);
}

/** A reasoning effort level; anything unknown falls back to the default. */
export function cfgEffort(key: string): Effort {
  const v = cfg(key) as Effort;
  return EFFORTS.includes(v) ? v : ((SETTING_BY_KEY.get(key)?.default ?? "low") as Effort);
}

/**
 * OpenRouter's `reasoning` option for a token ceiling. Zero turns reasoning
 * off rather than leaving it to the model's default, which may be unbounded.
 */
export const reasoningTokens = (n: number) => (n > 0 ? { max_tokens: n } : { effort: "none" as const });

/** Splits a fallback list. "none" (or nothing) means no fallbacks. */
export const parseModelList = (raw: string): string[] =>
  raw.trim().toLowerCase() === "none"
    ? []
    : [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];

/** An ordered fallback list (see `parseModelList`). */
export const cfgModels = (key: string): string[] => parseModelList(cfg(key));

/** A non-negative integer; anything unusable falls back to the default. */
export function cfgInt(key: string, fallback?: number): number {
  const n = Number(cfg(key));
  if (Number.isInteger(n) && n >= 0) return n;
  return fallback ?? Number(SETTING_BY_KEY.get(key)?.default ?? 0);
}

/**
 * Validates one admin-entered value. Returns the cleaned value, or an error
 * message for the form. `knownModels` is the model catalogue: an unpriced
 * model would be planned at the pessimistic fallback price and starve every
 * call.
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
        : { ok: false, error: "Not in the model catalogue. Add it there first." };
    case "models": {
      const ids = parseModelList(v);
      if (ids.length === 0) return { ok: true, value: "none" };
      if (ids.length > 4) return { ok: false, error: "At most 4 fallbacks." };
      const bad = ids.filter((id) => !knownModels.has(id));
      return bad.length
        ? { ok: false, error: `Not in the model catalogue: ${bad.join(", ")}.` }
        : { ok: true, value: ids.join(",") };
    }
    case "effort":
      return (EFFORTS as readonly string[]).includes(v)
        ? { ok: true, value: v }
        : { ok: false, error: `One of ${EFFORTS.join(", ")}.` };
    case "ratio": {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 1
        ? { ok: true, value: String(n) }
        : { ok: false, error: "A number from 0 to 1." };
    }
    case "catalog":
      // Structural checks need lib/models.ts; lib/settings.ts runs them.
      return { ok: true, value: v };
    case "usd": {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 && n <= 5
        ? { ok: true, value: String(n) }
        : { ok: false, error: "A dollar amount above 0 and at most 5." };
    }
    case "int": {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 && n <= 200_000
        ? { ok: true, value: String(n) }
        : { ok: false, error: "A whole number from 0 to 200,000." };
    }
    case "bool":
      return v === "true" || v === "false" ? { ok: true, value: v } : { ok: false, error: "true or false." };
  }
}
