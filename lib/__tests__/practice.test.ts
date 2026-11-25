import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  type PracticeQuestion,
  PracticeSetSchema,
  markChoices,
  markNumber,
  normalizePracticeQuestion,
  parseNumber,
  clampCount,
  hasTried,
  scoreOf,
  triedCount,
} from "../practice";

const base: PracticeQuestion = {
  format: "numerical",
  difficulty: 3,
  concept: "x",
  question: "q",
  options: [],
  optionTraps: [],
  hint: "h",
  steps: [{ title: "t", body: "b" }],
  finalAnswer: "2.5",
  correctOptions: [],
  numericAnswer: 2.5,
  tolerance: null,
  unit: "m/s",
};

describe("parseNumber", () => {
  it.each([
    ["2.5", 2.5],
    ["  -3 ", -3],
    ["−3", -3],
    ["1/4", 0.25],
    ["3e8", 3e8],
    ["3 × 10^8", 3e8],
    ["2.5e-3", 0.0025],
    ["2.5 m/s", 2.5],
    ["30°", 30],
    ["1,200", 1200],
  ])("%s → %s", (raw, n) => expect(parseNumber(raw)).toBeCloseTo(n));

  it.each(["", "abc", "1/0", "--2"])("rejects %j", (raw) => expect(parseNumber(raw)).toBeNull());
});

describe("markNumber", () => {
  it("accepts within 1% of the key", () => {
    expect(markNumber(base, "2.52")?.verdict).toBe("correct");
    expect(markNumber(base, "2.6")?.verdict).toBe("wrong");
  });
  it("honours a looser stated tolerance", () => {
    expect(markNumber({ ...base, tolerance: 0.2 }, "2.65")?.verdict).toBe("correct");
  });
  it("integer type is exact", () => {
    const q = { ...base, format: "integer" as const, numericAnswer: 4 };
    expect(markNumber(q, "4")?.verdict).toBe("correct");
    expect(markNumber(q, "4.02")?.verdict).toBe("wrong");
  });
  it("returns null for unparseable input rather than marking it wrong", () => {
    expect(markNumber(base, "dunno")).toBeNull();
  });
});

describe("markChoices", () => {
  const multi = { format: "multi" as const, correctOptions: ["A", "C"] };
  it("full, partial and wrong, JEE Advanced style", () => {
    expect(markChoices(multi, ["A", "C"]).verdict).toBe("correct");
    expect(markChoices(multi, ["A"]).verdict).toBe("partial");
    expect(markChoices(multi, ["A", "B"]).verdict).toBe("wrong");
  });
  it("single-correct has no partial credit", () => {
    expect(markChoices({ format: "mcq", correctOptions: ["B"] }, ["A"]).verdict).toBe("wrong");
    expect(markChoices({ format: "mcq", correctOptions: ["B"] }, ["B"]).verdict).toBe("correct");
  });
});

describe("normalizePracticeQuestion", () => {
  it("cleans letters and keeps one key for single-correct", () => {
    const q = normalizePracticeQuestion({
      ...base,
      format: "mcq",
      options: ["a", "b", "c", "d"],
      correctOptions: ["(b)", "C"],
      numericAnswer: 3,
    });
    expect(q.correctOptions).toEqual(["B"]);
    expect(q.numericAnswer).toBeNull();
  });
  it("degrades an unmarkable question to self-marked", () => {
    expect(normalizePracticeQuestion({ ...base, format: "mcq", options: ["a", "b"], correctOptions: ["Z"] }).format).toBe(
      "subjective",
    );
    expect(normalizePracticeQuestion({ ...base, numericAnswer: null }).format).toBe("subjective");
  });
  it("clamps difficulty and rounds integer keys", () => {
    const q = normalizePracticeQuestion({ ...base, format: "integer", difficulty: 9, numericAnswer: 3.9999 });
    expect(q.difficulty).toBe(5);
    expect(q.numericAnswer).toBe(4);
  });
});

describe("scoreOf", () => {
  it("counts correct and self-marked, not solution-viewed", () => {
    const s = scoreOf({
      questions: [base, base, base],
      attempts: {
        0: { response: "2.5", marking: { verdict: "correct", note: "" }, hintShown: false, solutionShown: false, tries: 1 },
        1: { response: "", marking: null, hintShown: false, solutionShown: true, tries: 0 },
      },
    });
    expect(s).toEqual({ correct: 1, done: 2, total: 3 });
  });
});

describe("practice schema portability", () => {
  const json = JSON.stringify(z.toJSONSchema(PracticeSetSchema, { io: "input", unrepresentable: "any" }));
  it("has no oneOf/anyOf-of-objects, tuples or validation keywords", () => {
    expect(json).not.toMatch(/"oneOf"|"prefixItems"|"minimum"|"maximum"|"maxLength"|"minLength"|"pattern"/);
  });
});

describe("solution lock", () => {
  const blank = { response: "", marking: null, hintShown: false, solutionShown: false, tries: 0 };

  it("counts a checked answer, a submitted subjective one, or an already-open solution as tried", () => {
    expect(hasTried(undefined)).toBe(false);
    expect(hasTried(blank)).toBe(false);
    expect(hasTried({ ...blank, hintShown: true })).toBe(false);
    expect(hasTried({ ...blank, tries: 1, marking: { verdict: "wrong", note: "" } })).toBe(true);
    expect(hasTried({ ...blank, submitted: true })).toBe(true);
    expect(hasTried({ ...blank, solutionShown: true })).toBe(true);
  });

  it("unlocks only when every question is tried", () => {
    const set = { questions: [base, base, base], attempts: { 0: { ...blank, tries: 1 }, 2: { ...blank, submitted: true } } };
    expect(triedCount(set)).toBe(2);
    expect(triedCount({ ...set, attempts: { ...set.attempts, 1: { ...blank, tries: 2 } } })).toBe(3);
  });

  it("clamps a custom count into range", () => {
    expect(clampCount(0)).toBe(1);
    expect(clampCount(7.4)).toBe(7);
    expect(clampCount(50)).toBe(10);
    expect(clampCount(NaN)).toBe(3);
  });
});

describe("optionTraps", () => {
  const mcq: PracticeQuestion = {
    ...base,
    format: "mcq",
    options: ["1", "2", "3", "4"],
    correctOptions: ["B"],
    optionTraps: ["Dropped the factor of 2.", "This is the right one, leaked.", "Used sin for cos."],
    numericAnswer: null,
  };

  it("never keeps a trap note on a correct option, and pads to one per option", () => {
    const n = normalizePracticeQuestion(mcq);
    expect(n.optionTraps).toEqual(["Dropped the factor of 2.", "", "Used sin for cos.", ""]);
  });

  it("tolerates a set saved before optionTraps existed", () => {
    const legacy = { ...mcq, optionTraps: undefined } as unknown as PracticeQuestion;
    expect(normalizePracticeQuestion(legacy).optionTraps).toEqual(["", "", "", ""]);
  });
});

