import { z } from "zod";
import type { Classification } from "./schemas";

/**
 * Practice questions: the schema a model fills, and the marking the browser
 * does. Shared by the server (which asks for the set) and the client (which
 * renders and marks it), so it imports nothing server-only.
 *
 * The schema follows the portability rules at the top of `schemas.ts`: no
 * tuples, no unions, no validation keywords — ranges live in `.describe()`
 * text and are clamped in `normalizePracticeQuestion`.
 */

/* --------------------------------------------------------------- formats */

/** What a student can ask for. `original` and `mixed` resolve to the rest. */
export const PRACTICE_FORMATS = ["original", "mcq", "multi", "numerical", "integer", "subjective", "mixed"] as const;
export type PracticeFormatChoice = (typeof PRACTICE_FORMATS)[number];

/** What a generated question actually is. */
export const QUESTION_FORMATS = ["mcq", "multi", "numerical", "integer", "subjective"] as const;
export type QuestionFormat = (typeof QUESTION_FORMATS)[number];

export const FORMAT_LABEL: Record<PracticeFormatChoice, string> = {
  original: "Same as original",
  mcq: "Single-correct MCQ",
  multi: "Multi-correct MCQ",
  numerical: "Numerical",
  integer: "Integer type",
  subjective: "Subjective",
  mixed: "Mixed",
};

export const FORMAT_HINT: Record<PracticeFormatChoice, string> = {
  original: "Match the question you solved",
  mcq: "Four options, one right",
  multi: "One or more options right",
  numerical: "Type a decimal answer",
  integer: "Answer is a whole number",
  subjective: "Write it out, mark yourself",
  mixed: "A bit of everything",
};

/** Short tag shown on a question card. */
export const FORMAT_TAG: Record<QuestionFormat, string> = {
  mcq: "Single correct",
  multi: "One or more correct",
  numerical: "Numerical",
  integer: "Integer",
  subjective: "Subjective",
};

/** The practice format closest to the question the student photographed. */
export function originalFormat(c: Pick<Classification, "questionType">): QuestionFormat {
  switch (c.questionType) {
    case "mcq":
      return "mcq";
    case "numerical":
      return "numerical";
    default:
      return "subjective";
  }
}

export const DIFFICULTY_LABEL: Record<number, string> = {
  1: "Warm-up",
  2: "Easy",
  3: "Standard",
  4: "Challenging",
  5: "Advanced",
};

/** One-tap presets; any whole number from MIN to MAX can be typed instead. */
export const PRACTICE_COUNTS = [1, 3, 5] as const;
export const MIN_PRACTICE_COUNT = 1;
export const MAX_PRACTICE_COUNT = 10;
export type PracticeCount = number;

export const clampCount = (n: number) =>
  Math.min(MAX_PRACTICE_COUNT, Math.max(MIN_PRACTICE_COUNT, Math.round(Number.isFinite(n) ? n : 3)));

export interface PracticeRequest {
  difficulty: number;
  format: PracticeFormatChoice;
  count: PracticeCount;
}

/* ---------------------------------------------------------------- schema */

export const PracticeQuestionSchema = z.object({
  format: z.enum(QUESTION_FORMATS).describe("Which kind of question this is."),
  difficulty: z.number().describe("Integer 1-5 on the same scale the student asked for."),
  concept: z.string().describe("The one idea this question tests, in a few words."),
  question: z
    .string()
    .describe(
      "The question, self-contained, as an exam would print it. Markdown with all mathematics as LaTeX ($…$ inline, $$…$$ display). Never include the options or the answer here.",
    ),
  options: z
    .array(z.string())
    .describe("For 'mcq' and 'multi': exactly four options, LaTeX allowed, without an 'A)' prefix. Empty array otherwise."),
  optionTraps: z
    .array(z.string())
    .describe(
      "For 'mcq' and 'multi': one entry per option, in the same order. For a wrong option, the specific mistake that produces it, addressed to the student in one short sentence ('You used μmg cos θ, but the block may not be sliding.'), never stating the correct option or value. Empty string for a correct option. Empty array for other formats.",
    ),
  hint: z.string().describe("One nudge towards the method, without giving away any number or the answer."),
  steps: z
    .array(
      z.object({
        title: z.string().describe("Short imperative heading."),
        body: z.string().describe("The working, Markdown with LaTeX. Carry units."),
      }),
    )
    .describe("The full worked solution, written BEFORE deciding the answer key. Two to six steps."),
  finalAnswer: z.string().describe("The answer alone, as LaTeX, with units. For an MCQ, the option text(s)."),
  correctOptions: z
    .array(z.string())
    .describe("For 'mcq': the single correct letter, e.g. ['B']. For 'multi': every correct letter, e.g. ['A','C']. Empty otherwise."),
  numericAnswer: z
    .number()
    .nullable()
    .describe("For 'numerical' and 'integer': the answer as a plain number in the unit below. Null otherwise."),
  tolerance: z
    .number()
    .nullable()
    .describe("For 'numerical': the absolute tolerance a marker would accept, e.g. 0.01. Null otherwise."),
  unit: z.string().describe("Unit the numerical answer is typed in, e.g. 'm/s'. Empty string if none."),
});

export const PracticeSetSchema = z.object({
  questions: z.array(PracticeQuestionSchema).describe("Exactly the number of questions requested."),
});

export type PracticeQuestion = z.infer<typeof PracticeQuestionSchema>;
export type PracticeSet = z.infer<typeof PracticeSetSchema>;

/** A question as it streams in: any field may be missing or half-written. */
export type PartialPracticeQuestion = Partial<PracticeQuestion>;

const LETTERS = ["A", "B", "C", "D", "E", "F"];
export const letterAt = (i: number) => LETTERS[i] ?? String(i + 1);

/** Restores the invariants the JSON schema could not express. */
export function normalizePracticeQuestion(q: PracticeQuestion): PracticeQuestion {
  const format = QUESTION_FORMATS.includes(q.format) ? q.format : "subjective";
  const isChoice = format === "mcq" || format === "multi";
  const options = isChoice ? q.options.slice(0, LETTERS.length) : [];
  const valid = new Set(options.map((_, i) => letterAt(i)));
  let correct = isChoice
    ? [...new Set(q.correctOptions.map((l) => l.trim().toUpperCase().replace(/[^A-Z]/g, "")))].filter((l) => valid.has(l)).sort()
    : [];
  if (format === "mcq") correct = correct.slice(0, 1);

  // A choice question with no usable key, or a numeric one with no number,
  // cannot be marked automatically — degrade it to self-marked rather than
  // marking every answer wrong.
  const numeric = format === "numerical" || format === "integer";
  const unmarkable = (isChoice && correct.length === 0) || (numeric && !Number.isFinite(q.numericAnswer ?? NaN));

  return {
    ...q,
    format: unmarkable ? "subjective" : format,
    difficulty: Math.round(Math.min(5, Math.max(1, Number.isFinite(q.difficulty) ? q.difficulty : 3))),
    options: unmarkable ? [] : options,
    correctOptions: unmarkable ? [] : correct,
    // One per option, and never on a correct one: a "trap" note there would
    // tell the student which option is right.
    optionTraps: unmarkable
      ? []
      : options.map((_, i) => (correct.includes(letterAt(i)) ? "" : (q.optionTraps?.[i] ?? "").trim())),
    numericAnswer: numeric && !unmarkable ? (format === "integer" ? Math.round(q.numericAnswer!) : q.numericAnswer) : null,
    tolerance: format === "numerical" && !unmarkable ? (q.tolerance ?? null) : null,
    unit: q.unit ?? "",
  };
}

/* --------------------------------------------------------------- marking */

export type Verdict = "correct" | "partial" | "wrong";

export interface Marking {
  verdict: Verdict;
  /** One line for the student. */
  note: string;
}

/**
 * JEE Advanced style for multi-correct: all right is full marks, a strict
 * subset of the right options is partial, any wrong option is wrong.
 */
export function markChoices(q: Pick<PracticeQuestion, "format" | "correctOptions">, picked: string[]): Marking {
  const key = new Set(q.correctOptions);
  const chosen = new Set(picked);
  const wrong = [...chosen].filter((l) => !key.has(l));
  const right = [...chosen].filter((l) => key.has(l));

  if (wrong.length === 0 && right.length === key.size) return { verdict: "correct", note: "Correct." };
  if (q.format === "multi" && wrong.length === 0 && right.length > 0) {
    const missed = key.size - right.length;
    return {
      verdict: "partial",
      note: `Partly right — ${missed} more correct option${missed === 1 ? "" : "s"}.`,
    };
  }
  return {
    verdict: "wrong",
    note: `Not quite. The answer is ${[...key].join(", ")}.`,
  };
}

/** Parses what a student typed: "2.5", "−3", "1/4", "3e8", "2.5 m/s". */
export function parseNumber(raw: string): number | null {
  const s = raw
    .trim()
    .replace(/[−–—]/g, "-")
    .replace(/,/g, "")
    .replace(/\s*(?:×|x|\*)\s*10\s*\^\s*\(?(-?\d+)\)?/g, "e$1") // 3 × 10^8 → 3e8
    .replace(/\s*[a-zA-Zµμ°%Ω][^\d]*$/, "") // drop a trailing unit: "2.5 m/s", "30°"
    .trim();
  if (!s) return null;
  const frac = /^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/.exec(s);
  if (frac) {
    const d = Number(frac[2]);
    return d === 0 ? null : Number(frac[1]) / d;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * A numerical answer is right within the question's tolerance, or 1% of the
 * key (and never tighter than rounding to two decimals), whichever is looser.
 */
export function markNumber(q: Pick<PracticeQuestion, "format" | "numericAnswer" | "tolerance" | "unit">, raw: string): Marking | null {
  const n = parseNumber(raw);
  if (n === null) return null;
  const key = q.numericAnswer ?? NaN;
  const unit = q.unit ? ` ${q.unit}` : "";
  if (q.format === "integer") {
    return Number.isInteger(n) && n === key
      ? { verdict: "correct", note: "Correct." }
      : { verdict: "wrong", note: `Not quite. The answer is ${key}${unit}.` };
  }
  const tol = Math.max(q.tolerance ?? 0, Math.abs(key) * 0.01, 0.005);
  return Math.abs(n - key) <= tol
    ? { verdict: "correct", note: "Correct." }
    : { verdict: "wrong", note: `Not quite. The answer is ${formatNumber(key)}${unit}.` };
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e6 || abs < 1e-3)) return n.toExponential(3).replace(/\.?0+e/, "e");
  return String(Number(n.toPrecision(6)));
}

/* -------------------------------------------------------------- attempts */

/** One student's attempt at one practice question, kept with the set. */
export interface Attempt {
  /** Picked letters (choice formats) or the typed answer (others). */
  response: string[] | string;
  marking: Marking | null;
  hintShown: boolean;
  solutionShown: boolean;
  /** Subjective questions are marked by the student. */
  selfMarked?: "got-it" | "not-quite";
  /** A subjective answer handed in (choice and numeric ones count `tries`). */
  submitted?: boolean;
  tries: number;
}

/** A generated set as the app stores it, with the student's progress. */
export interface SavedPracticeSet {
  id: string;
  at: number;
  request: PracticeRequest;
  questions: PracticeQuestion[];
  attempts: Record<number, Attempt>;
}

export function isDone(a: Attempt | undefined): boolean {
  if (!a) return false;
  return a.marking?.verdict === "correct" || a.solutionShown || !!a.selfMarked;
}

/**
 * Has the student had a real go at this question? Solutions stay locked
 * until every question in the set has been tried. A solution already open
 * (sets saved before the lock existed) counts, so nothing re-locks.
 */
export function hasTried(a: Attempt | undefined): boolean {
  if (!a) return false;
  return a.tries > 0 || !!a.submitted || !!a.selfMarked || a.solutionShown;
}

export function triedCount(set: Pick<SavedPracticeSet, "questions" | "attempts">): number {
  return set.questions.reduce((n, _, i) => n + (hasTried(set.attempts[i]) ? 1 : 0), 0);
}

export function scoreOf(set: Pick<SavedPracticeSet, "questions" | "attempts">) {
  let correct = 0;
  let done = 0;
  for (let i = 0; i < set.questions.length; i++) {
    const a = set.attempts[i];
    if (isDone(a)) done++;
    // First-try-or-retry correct, without having looked at the solution first.
    if (a && (a.marking?.verdict === "correct" || a.selfMarked === "got-it")) correct++;
  }
  return { correct, done, total: set.questions.length };
}
