import { describe, expect, it } from "vitest";
import { Budget } from "../budget";
import { IMAGE_TOKENS, affordableOutputTokens, costOf, honorsOutputCap, worstCaseCost } from "../models";
import { MIN_REASONING_TOKENS, escalationRoute, jsonReserve, planSolve, selectRoute } from "../router";
import type { Classification } from "../schemas";
import { normalizeAnswer, normalizeClassification } from "../schemas";

const base: Classification = {
  subject: "physics",
  topic: "kinematics",
  level: "board",
  difficulty: 2,
  questionType: "numerical",
  questionText: "A ball is thrown...",
  options: [],
  multipleQuestions: false,
  questionCount: 1,
  imageIssues: [],
  confidence: 0.95,
  needsVisual: false,
  visualTypes: [],
  selection: [],
};

const c = (over: Partial<Classification>): Classification => ({ ...base, ...over });

describe("selectRoute", () => {
  it("short-circuits when no question was found, spending nothing on pass 2", () => {
    const r = selectRoute(c({ subject: "other", confidence: 0.1 }));
    expect(r.tier).toBeNull();
    expect(r.models).toEqual([]);
    expect(r.crossCheck).toBe(false);
  });

  it.each([
    ["easy school question", { difficulty: 1, level: "school" as const }, "fast"],
    ["two-step board question", { difficulty: 2, level: "board" as const }, "fast"],
    ["easy JEE Main question — level alone no longer forces a tier", { difficulty: 2, level: "jee-main" as const }, "fast"],
    ["easy NEET question", { difficulty: 2, level: "neet" as const }, "fast"],
    ["mid-difficulty question", { difficulty: 3 }, "standard"],
    ["high difficulty", { difficulty: 4 }, "hard"],
    ["hardest difficulty", { difficulty: 5 }, "hard"],
    ["JEE Advanced by level alone", { difficulty: 2, level: "jee-advanced" as const }, "hard"],
  ])("routes %s to %s", (_label, over, expected) => {
    expect(selectRoute(c(over)).tier).toBe(expected);
  });

  it("gives proofs and derivations room to reason regardless of stated difficulty", () => {
    expect(selectRoute(c({ questionType: "proof", difficulty: 1, level: "school" })).tier).toBe("standard");
    expect(selectRoute(c({ questionType: "derivation", difficulty: 2, level: "board" })).tier).toBe("standard");
  });

  describe("marginal images are bumped UP, not down", () => {
    it("bumps on low transcription confidence", () => {
      expect(selectRoute(c({ difficulty: 1, confidence: 0.4 })).tier).toBe("standard");
    });

    it("bumps on image issues that dented the reading", () => {
      expect(selectRoute(c({ difficulty: 1, confidence: 0.7, imageIssues: ["glare on exponent"] })).tier).toBe(
        "standard",
      );
    });

    it("ignores minor issues on a confidently read photo", () => {
      expect(selectRoute(c({ difficulty: 1, confidence: 0.92, imageIssues: ["slight tilt"] })).tier).toBe("fast");
    });

    it("explains the bump in the reason trace", () => {
      expect(selectRoute(c({ difficulty: 1, confidence: 0.3 })).reason).toContain("bumped");
    });

    it("bumps at most one tier, even when confidence and issues both fire", () => {
      const r = selectRoute(c({ difficulty: 1, confidence: 0.2, imageIssues: ["blurred", "cropped"] }));
      expect(r.tier).toBe("standard");
    });

    it("cannot bump past the top tier", () => {
      expect(selectRoute(c({ difficulty: 5, confidence: 0.1 })).tier).toBe("hard");
    });
  });

  describe("cross-check", () => {
    it("checks single-answer questions on the cheap tiers", () => {
      expect(selectRoute(c({ questionType: "numerical", difficulty: 1 })).crossCheck).toBe(true);
      expect(selectRoute(c({ questionType: "mcq", difficulty: 3 })).crossCheck).toBe(true);
    });

    it("does not check open-ended answers", () => {
      for (const questionType of ["proof", "derivation", "subjective"] as const) {
        expect(selectRoute(c({ questionType })).crossCheck).toBe(false);
      }
    });

    it("does not check the hard tier, where no budget is left to act on it", () => {
      expect(selectRoute(c({ difficulty: 5 })).crossCheck).toBe(false);
    });

    it("does not check from an untrustworthy transcript", () => {
      expect(selectRoute(c({ difficulty: 1, confidence: 0.5 })).crossCheck).toBe(false);
    });
  });

  it("always offers at least one fallback so a provider outage is survivable", () => {
    for (const d of [1, 3, 5]) {
      const r = selectRoute(c({ difficulty: d }));
      expect(r.models.length).toBeGreaterThanOrEqual(2);
      expect(new Set(r.models).size).toBe(r.models.length);
    }
  });

  it("allows more reasoning on harder tiers", () => {
    const fast = selectRoute(c({ difficulty: 1 })).reasoningTokens;
    const standard = selectRoute(c({ difficulty: 3 })).reasoningTokens;
    const hard = selectRoute(c({ difficulty: 5 })).reasoningTokens;
    expect(fast).toBeLessThan(standard);
    expect(standard).toBeLessThanOrEqual(hard);
  });

  it("escalates to a route that is not itself cross-checked", () => {
    const esc = escalationRoute(selectRoute(c({ difficulty: 1 })));
    expect(esc.crossCheck).toBe(false);
    expect(esc.reason).toContain("escalated");
  });
});

/* -------------------------------------------------------------------------- */

const PROMPT_TOKENS = 2_000; // system + schema + transcript, roughly

describe("planSolve", () => {
  it("never plans a call whose worst case exceeds the allowance", () => {
    for (const difficulty of [1, 3, 5]) {
      const route = selectRoute(c({ difficulty }));
      for (const allowance of [0.005, 0.01, 0.02, 0.03, 0.045]) {
        const plan = planSolve({ route, promptTokens: PROMPT_TOKENS, allowanceUsd: allowance, questionCount: 1 });
        if (plan) expect(plan.worstCaseUsd).toBeLessThanOrEqual(Math.min(allowance, route.targetUsd) + 1e-9);
      }
    }
  });

  it("holds back enough output for the JSON after reasoning", () => {
    const plan = planSolve({
      route: selectRoute(c({ difficulty: 5 })),
      promptTokens: PROMPT_TOKENS,
      allowanceUsd: 0.04,
      questionCount: 1,
    })!;
    expect(plan.maxOutputTokens - plan.reasoningTokens).toBe(jsonReserve(1));
    expect(plan.reasoningTokens).toBeGreaterThanOrEqual(MIN_REASONING_TOKENS);
  });

  it("holds back more output for each further question in the photo", () => {
    expect(jsonReserve(2)).toBeGreaterThan(jsonReserve(1));
    expect(jsonReserve(3)).toBeGreaterThan(jsonReserve(2));
  });

  it("scales a tier's reasoning and target with the number of questions", () => {
    const route = selectRoute(c({ difficulty: 3 }));
    const one = planSolve({ route, promptTokens: PROMPT_TOKENS, allowanceUsd: 0.05, questionCount: 1 })!;
    const three = planSolve({ route, promptTokens: PROMPT_TOKENS, allowanceUsd: 0.15, questionCount: 3 })!;
    expect(three.reasoningTokens).toBeGreaterThan(one.reasoningTokens);
    expect(three.worstCaseUsd).toBeLessThanOrEqual(route.targetUsd * 3 + 1e-9);
  });

  it("refuses rather than starting a call that would truncate mid-answer", () => {
    const plan = planSolve({
      route: selectRoute(c({ difficulty: 5 })),
      promptTokens: PROMPT_TOKENS,
      allowanceUsd: 0.005,
      questionCount: 1,
    });
    expect(plan).toBeNull();
  });

  it("stretches past a tier's target rather than failing a multi-question photo", () => {
    // Regression: two questions on the fast tier needed a 3,500-token JSON
    // reserve, the $0.02 target left ~540 reasoning tokens, and the solve was
    // refused with 96% of the budget unspent.
    const route = selectRoute(c({ difficulty: 2, questionCount: 2 }));
    const plan = planSolve({ route, promptTokens: 2_500, allowanceUsd: 0.045, questionCount: 2 });
    expect(plan).not.toBeNull();
    expect(plan!.reasoningTokens).toBeGreaterThanOrEqual(MIN_REASONING_TOKENS);
    expect(plan!.worstCaseUsd).toBeLessThanOrEqual(0.045);
  });

  it("refuses to route to a model that ignores max_tokens", () => {
    const route = { ...selectRoute(c({ difficulty: 5 })), models: ["x-ai/grok-4.7", "qwen/qwen3.8-flash"] };
    const plan = planSolve({ route, promptTokens: PROMPT_TOKENS, allowanceUsd: 0.04, questionCount: 1 })!;
    expect(plan.models).toEqual(["qwen/qwen3.8-flash"]);
    const only = { ...route, models: ["x-ai/grok-4.7"] };
    expect(planSolve({ route: only, promptTokens: PROMPT_TOKENS, allowanceUsd: 0.04, questionCount: 1 })).toBeNull();
  });

  it("routes no default tier to a model that ignores max_tokens", () => {
    for (const difficulty of [1, 3, 5]) {
      for (const m of selectRoute(c({ difficulty })).models) expect(honorsOutputCap(m)).toBe(true);
    }
    for (const m of escalationRoute(selectRoute(c({}))).models) expect(honorsOutputCap(m)).toBe(true);
  });

  it("caps the cheap tiers at their target so budget is left to escalate", () => {
    const route = selectRoute(c({ difficulty: 1 }));
    const plan = planSolve({ route, promptTokens: PROMPT_TOKENS, allowanceUsd: 0.05, questionCount: 1 })!;
    expect(plan.worstCaseUsd).toBeLessThanOrEqual(route.targetUsd);
  });

  it("fits a full hard-tier answer, with diagrams held back, inside $0.05", () => {
    const route = selectRoute(c({ difficulty: 5 }));
    const intake = 0.003;
    const diagrams = 2 * 0.004;
    const plan = planSolve({
      route,
      promptTokens: PROMPT_TOKENS,
      allowanceUsd: 0.05 - intake - diagrams,
      questionCount: 1,
    });
    expect(plan).not.toBeNull();
    expect(intake + diagrams + plan!.worstCaseUsd).toBeLessThanOrEqual(0.05);
  });
});

describe("price arithmetic", () => {
  it("prices a call per million tokens", () => {
    // gemini-3.1-flash-lite: $0.25 in / $1.50 out.
    expect(costOf("google/gemini-3.1-flash-lite", 1_000_000, 0)).toBeCloseTo(0.25);
    expect(costOf("google/gemini-3.1-flash-lite", 0, 1_000_000)).toBeCloseTo(1.5);
  });

  it("plans a fallback chain at its most expensive member", () => {
    const chain = ["qwen/qwen3.8-flash", "google/gemini-3.8-flash"];
    expect(worstCaseCost(chain, 1000, 1000)).toBe(costOf("google/gemini-3.8-flash", 1000, 1000));
    const tokens = affordableOutputTokens(chain, 1000, 0.01);
    expect(costOf("google/gemini-3.8-flash", 1000, tokens)).toBeLessThanOrEqual(0.01 + 1e-9);
  });

  it("affords nothing when the input alone is over budget", () => {
    expect(affordableOutputTokens(["google/gemini-3.8-flash"], 100_000, 0.01)).toBe(0);
  });

  it("plans an unknown model pessimistically rather than for free", () => {
    expect(costOf("someone/new-model", 0, 1_000_000)).toBeGreaterThanOrEqual(10);
  });

  it("counts the image in planned input", () => {
    expect(IMAGE_TOKENS).toBeGreaterThan(0);
  });
});

describe("Budget", () => {
  const call = (cost: number) => ({ role: "solver" as const, model: "m", ms: 1, cost, estimated: false });

  it("refuses a reservation it cannot cover", () => {
    const b = new Budget(0.05);
    expect(b.reserve(0.06)).toBeNull();
    expect(b.reserve(0.05)).not.toBeNull();
    expect(b.reserve(0.001)).toBeNull();
  });

  it("returns the unspent part of a reservation on settle", () => {
    const b = new Budget(0.05);
    const r = b.reserve(0.03)!;
    expect(b.remaining).toBeCloseTo(0.02);
    b.settle(r, call(0.01));
    expect(b.spent).toBeCloseTo(0.01);
    expect(b.remaining).toBeCloseTo(0.04);
  });

  it("keeps parallel reservations from jointly overspending", () => {
    const b = new Budget(0.01);
    const got = [b.reserve(0.004), b.reserve(0.004), b.reserve(0.004)];
    expect(got.filter(Boolean)).toHaveLength(2);
  });

  it("multiplies the cap by the questions in the photo", () => {
    const b = new Budget(0.05);
    expect(b.forQuestions(3)).toBe(3);
    expect(b.cap).toBeCloseTo(0.15);
  });

  it("stops multiplying at DSOLVE_MAX_QUESTIONS, so one photo cannot run away", () => {
    const b = new Budget(0.05);
    expect(b.forQuestions(12)).toBe(4);
    expect(b.cap).toBeCloseTo(0.2);
  });

  it("settles a reservation only once", () => {
    const b = new Budget(0.05);
    const r = b.reserve(0.02)!;
    b.settle(r, call(0.01));
    b.settle(r, call(0));
    expect(b.remaining).toBeCloseTo(0.04);
    expect(b.calls).toHaveLength(2);
  });
});

describe("normalizeClassification", () => {
  it("clamps out-of-range values the JSON schema could not constrain", () => {
    const n = normalizeClassification(c({ difficulty: 9, confidence: 1.7 }));
    expect(n.difficulty).toBe(5);
    expect(n.confidence).toBe(1);
  });

  it("rounds fractional difficulty", () => {
    expect(normalizeClassification(c({ difficulty: 3.6 })).difficulty).toBe(4);
  });

  it("survives a non-finite difficulty without producing NaN", () => {
    expect(normalizeClassification(c({ difficulty: NaN })).difficulty).toBe(1);
  });

  it("drops stray options when nothing was recognised", () => {
    expect(normalizeClassification(c({ subject: "other", options: ["A", "B"] })).options).toEqual([]);
  });

  it("drops diagram types when no diagram is needed", () => {
    expect(normalizeClassification(c({ needsVisual: false, visualTypes: ["plot2d"] })).visualTypes).toEqual([]);
  });

  it("dedupes diagram types", () => {
    expect(
      normalizeClassification(c({ needsVisual: true, visualTypes: ["vectors", "vectors", "plot2d"] })).visualTypes,
    ).toEqual(["vectors", "plot2d"]);
  });

  it("derives questionCount from the boolean on old records, and the boolean from the count", () => {
    const legacy = { ...base, multipleQuestions: true } as Partial<Classification>;
    delete legacy.questionCount;
    expect(normalizeClassification(legacy as Classification).questionCount).toBe(2);
    const counted = normalizeClassification(c({ multipleQuestions: false, questionCount: 3 }));
    expect(counted.multipleQuestions).toBe(true);
    expect(normalizeClassification(c({ questionCount: 0 })).questionCount).toBe(1);
  });

  it("treats a record saved before needsVisual existed as needing none", () => {
    const legacy = { ...base } as Partial<Classification>;
    delete legacy.needsVisual;
    delete legacy.visualTypes;
    const n = normalizeClassification(legacy as Classification);
    expect(n.needsVisual).toBe(false);
    expect(n.visualTypes).toEqual([]);
  });
});

describe("normalizeAnswer", () => {
  const out = (finalAnswer: string, answerChoice: string | null) => ({ finalAnswer, answerChoice });

  it("moves a non-MCQ answer out of answerChoice when finalAnswer is empty", () => {
    // Seen live from glm-5.3-flash: a blank answer box with the answer in the option badge.
    expect(normalizeAnswer(out("", "The image is real, 60 cm behind the lens."), "subjective")).toEqual(
      out("The image is real, 60 cm behind the lens.", null),
    );
  });

  it("drops a stray option letter on a non-MCQ", () => {
    expect(normalizeAnswer(out("$v = 60$ cm", "A"), "numerical")).toEqual(out("$v = 60$ cm", null));
  });

  it("leaves an MCQ's option alone", () => {
    expect(normalizeAnswer(out("0.21", "A"), "mcq")).toEqual(out("0.21", "A"));
  });
});

describe("selection", () => {
  it("a student's selection decides the question count, so they pay only for what is solved", () => {
    const n = normalizeClassification(c({ questionCount: 2, multipleQuestions: true, selection: ["Q.10"] }));
    expect(n.questionCount).toBe(1);
    expect(n.multipleQuestions).toBe(false);
    expect(normalizeClassification(c({ questionCount: 5, selection: ["Q3", "Q5"] })).questionCount).toBe(2);
  });
});
