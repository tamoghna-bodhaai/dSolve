import type { PreparedImage } from "./image";
import type { Classification } from "./schemas";

/**
 * Everything the composer can hand to a solve: a photo, a typed question, or
 * a transcript the student corrected after intake. All three carry the
 * student's optional instruction and the try-first choice.
 */
export type SolveInput =
  | { kind: "photo"; image: PreparedImage; instruction: string; tryFirst: boolean }
  | { kind: "text"; text: string; instruction: string; tryFirst: boolean }
  | { kind: "edit"; classification: Classification; image: PreparedImage | null; instruction: string; tryFirst: boolean };

export const MAX_INSTRUCTION = 300;
export const MAX_TYPED = 6_000;

/** The request body `/api/solve` expects for an input. */
export function solveBody(input: SolveInput): Record<string, unknown> {
  const common = { instruction: input.instruction.trim(), tryFirst: input.tryFirst };
  switch (input.kind) {
    case "photo":
      return { ...common, image: input.image.dataUrl, thumb: input.image.thumbUrl || null };
    case "text":
      return { ...common, text: input.text.trim() };
    case "edit":
      return {
        ...common,
        edit: input.classification,
        image: input.image?.dataUrl,
        thumb: input.image?.thumbUrl || null,
      };
  }
}

/**
 * A rough count of the questions an instruction picks ("only Q3, Q5 and 7"),
 * for the credit estimate before submitting. Intake makes the real count;
 * this only has to be right often enough to set expectations.
 */
export function guessSelectedCount(instruction: string): number | null {
  const s = instruction.toLowerCase();
  if (!/\b(only|just|solve|do|questions?|q\.?)\b/.test(s)) return null;
  const range = s.match(/\b(?:q\.?\s*)?(\d{1,3})\s*(?:-|–|to)\s*(?:q\.?\s*)?(\d{1,3})\b/);
  if (range) {
    const n = Number(range[2]) - Number(range[1]) + 1;
    if (n >= 1 && n <= 50) return n;
  }
  const labels = s.match(/\bq?\.?\s*\d{1,3}\s*(?:\([a-z]\)|[a-z]\b)?/g);
  const distinct = new Set((labels ?? []).map((l) => l.replace(/[^0-9]/g, "")));
  return distinct.size > 0 ? distinct.size : null;
}

/*
 * A solve started from another page (re-solving a corrected transcript from a
 * saved solution) is handed to the home page through sessionStorage: the solve
 * flow, streaming and all, lives there and nowhere else.
 */
const PENDING_KEY = "dsolve.pending-solve";

export function setPendingSolve(input: Extract<SolveInput, { kind: "edit" | "text" }>) {
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(input));
  } catch {
    /* storage blocked: the caller falls back to a plain navigation */
  }
}

export function takePendingSolve(): SolveInput | null {
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_KEY);
    return JSON.parse(raw) as SolveInput;
  } catch {
    return null;
  }
}
