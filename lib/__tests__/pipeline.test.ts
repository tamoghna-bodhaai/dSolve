import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SolveEvent } from "../events";
import type { Check, Classification, SolverOutput } from "../schemas";

/**
 * Orchestration tests: every model call is faked, so these exercise the
 * agent wiring, the budget and the escalation logic without a network.
 */

vi.mock("../openrouter", () => ({
  openrouter: () => ({ chat: (model: string, opts: unknown) => ({ model, opts }) }),
}));

const generateText = vi.fn();
const streamText = vi.fn();
vi.mock("ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("ai")>()),
  generateText: (...a: unknown[]) => generateText(...a),
  streamText: (...a: unknown[]) => streamText(...a),
}));

const { runSolve } = await import("../pipeline");
const { Budget } = await import("../budget");
const prompts = await import("../prompts");

/* ---------------------------------------------------------------- fixtures */

const classification = (over: Partial<Classification> = {}): Classification => ({
  subject: "physics",
  topic: "inclined plane",
  level: "board",
  difficulty: 2,
  questionType: "numerical",
  questionText: "A block on a 30° incline...",
  options: [],
  multipleQuestions: false,
  questionCount: 1,
  imageIssues: [],
  confidence: 0.95,
  needsVisual: true,
  visualTypes: ["vectors"],
  selection: [],
  ...over,
});

const solverOutput = (answer: string, withDiagram = true): SolverOutput => ({
  restatement: "r",
  given: [],
  find: "f",
  approach: "a",
  steps: [
    {
      title: "Draw the forces",
      body: "Weight, normal, friction.",
      diagram: withDiagram ? { type: "vectors", brief: "block on 30° incline, mg down, N normal" } : null,
    },
    { title: "Resolve", body: "Along the slope.", diagram: null },
  ],
  finalAnswer: answer,
  answerChoice: null,
  checks: ["units"],
  pitfalls: ["sign"],
  concepts: [{ name: "Newton's second law", statement: "$F = ma$" }],
});

const vectorsPayload = {
  caption: "Forces on the block",
  vectors: {
    mode: "freebody",
    shape: "incline",
    inclineAngle: 30,
    vectors: [{ label: "mg", angleDeg: 270, magnitude: 1, kind: "force" }],
  },
};

const meta = (model: string, cost: number) => ({
  usage: { inputTokens: 1000, outputTokens: 500 },
  providerMetadata: { openrouter: { usage: { cost } } },
  response: { modelId: model },
});

interface Script {
  classification: Classification;
  solves: SolverOutput[];
  check?: Check | null;
  diagramOk?: boolean;
  /** Reported cost per call, by role. */
  cost?: Partial<Record<"intake" | "solver" | "checker" | "diagram", number>>;
}

function install(s: Script) {
  const cost = { intake: 0.001, solver: 0.004, checker: 0.002, diagram: 0.001, ...s.cost };
  let solveIndex = 0;

  generateText.mockImplementation(async (args: { system: string; model: { model: string } }) => {
    if (args.system.startsWith(prompts.CLASSIFIER_SYSTEM)) {
      return { output: s.classification, ...meta(args.model.model, cost.intake) };
    }
    if (args.system === prompts.CHECKER_SYSTEM) {
      if (!s.check) throw new Error("checker down");
      return { output: s.check, ...meta(args.model.model, cost.checker) };
    }
    if (args.system === prompts.DIAGRAM_SYSTEM) {
      if (s.diagramOk === false) throw new Error("diagram down");
      return { output: vectorsPayload, ...meta(args.model.model, cost.diagram) };
    }
    throw new Error(`unexpected system prompt: ${args.system.slice(0, 40)}`);
  });

  streamText.mockImplementation((args: { model: { model: string } }) => {
    const out = s.solves[Math.min(solveIndex++, s.solves.length - 1)];
    return {
      partialOutputStream: (async function* () {
        yield { restatement: out.restatement };
        yield { ...out, steps: out.steps.slice(0, 1) };
        yield out;
      })(),
      output: Promise.resolve(out),
      finalStep: Promise.resolve(meta(args.model.model, cost.solver)),
    };
  });
}

const image = { base64: "AAAA", mediaType: "image/jpeg" };

async function run(budgetUsd = 0.05) {
  const events: SolveEvent[] = [];
  const result = await runSolve({ image, emit: (e) => events.push(e), budget: new Budget(budgetUsd) });
  return { events, result, types: events.map((e) => e.t) };
}

const correct: Check = {
  independentAnswer: "$4.9$ m/s²",
  independentChoice: null,
  agrees: true,
  confidence: 0.9,
  discrepancy: "",
};
const wrong: Check = { ...correct, agrees: false, independentAnswer: "$9.8$ m/s²", discrepancy: "used cos instead of sin" };

beforeEach(() => {
  generateText.mockReset();
  streamText.mockReset();
});

/* ------------------------------------------------------------------- tests */

describe("runSolve", () => {
  it("stops after intake when there is no question, calling no solver", async () => {
    install({ classification: classification({ subject: "other", needsVisual: false, visualTypes: [] }), solves: [] });
    const { types, result } = await run();
    expect(types).toEqual(["classification", "no-question", "done"]);
    expect(streamText).not.toHaveBeenCalled();
    expect(result.meta.calls).toHaveLength(1);
  });

  it("solves, draws the requested diagram, cross-checks, and reports the total cost", async () => {
    install({ classification: classification(), solves: [solverOutput("$4.9$ m/s²")], check: correct });
    const { types, result } = await run();

    expect(types).toContain("visual");
    expect(types).toContain("check");
    expect(types.at(-2)).toBe("solution");
    expect(types.at(-1)).toBe("done");

    expect(result.solution!.steps[0].visual?.type).toBe("vectors");
    expect(result.solution!.steps[1].visual).toBeNull();
    expect(result.meta.check?.status).toBe("agreed");

    const roles = result.meta.calls!.map((c) => c.role).sort();
    expect(roles).toEqual(["checker", "diagram", "intake", "solver"]);
    expect(result.meta.costUsd).toBeCloseTo(0.001 + 0.004 + 0.002 + 0.001);
  });

  it("starts a step's diagram while the solution is still streaming", async () => {
    install({ classification: classification(), solves: [solverOutput("x")], check: correct });
    const { events } = await run();
    const firstVisual = events.findIndex((e) => e.t === "visual");
    const solution = events.findIndex((e) => e.t === "solution");
    expect(firstVisual).toBeGreaterThan(-1);
    expect(firstVisual).toBeLessThan(solution);
  });

  it("sends the solver no diagram instructions when intake said none are needed", async () => {
    install({
      classification: classification({ needsVisual: false, visualTypes: [] }),
      solves: [solverOutput("x", false)],
      check: correct,
    });
    const { result } = await run();
    const system = (streamText.mock.calls[0][0] as { system: string }).system;
    expect(system).not.toContain("Diagrams:");
    expect(result.meta.calls!.some((c) => c.role === "diagram")).toBe(false);
  });

  it("re-solves with a stronger model when a confident cross-check disagrees", async () => {
    install({
      classification: classification(),
      solves: [solverOutput("$9.8$ m/s²"), solverOutput("$4.9$ m/s²")],
      check: wrong,
    });
    const { types, result } = await run();

    expect(types).toContain("restart");
    expect(streamText).toHaveBeenCalledTimes(2);
    expect(result.solution!.finalAnswer).toBe("$4.9$ m/s²");
    expect(result.meta.check?.status).toBe("resolved");
    expect(result.meta.escalatedFrom).toBeTruthy();
    // The re-solve is not itself checked again.
    expect(result.meta.calls!.filter((c) => c.role === "checker")).toHaveLength(1);
  });

  it("does not act on a disagreement the checker is unsure of", async () => {
    install({
      classification: classification(),
      solves: [solverOutput("a")],
      check: { ...wrong, confidence: 0.3 },
    });
    const { types, result } = await run();
    expect(types).not.toContain("restart");
    expect(result.meta.check?.status).toBe("skipped");
  });

  it("flags the answer instead of re-solving when the budget cannot cover it", async () => {
    install({
      classification: classification({ needsVisual: false, visualTypes: [] }),
      solves: [solverOutput("a", false)],
      check: wrong,
      cost: { solver: 0.02 },
    });
    const { types, result } = await run(0.03);
    expect(types).not.toContain("restart");
    expect(result.meta.check?.status).toBe("disagreed");
    expect(result.solution!.finalAnswer).toBe("a");
  });

  it("keeps the step's prose when its diagram fails", async () => {
    install({ classification: classification(), solves: [solverOutput("x")], check: correct, diagramOk: false });
    const { types, result } = await run();
    expect(types).toContain("visual-failed");
    expect(result.solution!.steps[0].body).toBe("Weight, normal, friction.");
    expect(result.solution!.steps[0].visual).toBeNull();
  });

  it("still answers when the checker itself fails", async () => {
    install({ classification: classification(), solves: [solverOutput("x")], check: null });
    const { result } = await run();
    expect(result.solution).not.toBeNull();
    expect(result.meta.check?.status).toBe("skipped");
  });

  it("skips the checker on the hard tier", async () => {
    install({ classification: classification({ difficulty: 5 }), solves: [solverOutput("x")], check: correct });
    const { result } = await run();
    expect(result.meta.calls!.some((c) => c.role === "checker")).toBe(false);
    expect(result.meta.check).toBeNull();
  });

  it("caps the solver's output tokens and reasoning to fit the budget", async () => {
    install({ classification: classification({ difficulty: 5 }), solves: [solverOutput("x")] });
    await run();
    const args = streamText.mock.calls[0][0] as {
      maxOutputTokens: number;
      model: { opts: { reasoning: { max_tokens: number } } };
    };
    expect(args.maxOutputTokens).toBeGreaterThan(0);
    expect(args.model.opts.reasoning.max_tokens).toBeLessThan(args.maxOutputTokens);
  });

  it("refuses up front when the budget cannot fund any solve", async () => {
    install({ classification: classification({ difficulty: 5 }), solves: [solverOutput("x")] });
    const { types, result } = await run(0.004);
    expect(streamText).not.toHaveBeenCalled();
    expect(types).toContain("error");
    expect(result.solution).toBeNull();
  });

  it("gives a photo of N questions N times the per-question budget", async () => {
    install({
      classification: classification({ multipleQuestions: true, questionCount: 3, needsVisual: false, visualTypes: [] }),
      solves: [solverOutput("Q1: a; Q2: b; Q3: c", false)],
      check: correct,
    });
    const { result } = await run(0.05);
    expect(result.meta.budgetUsd).toBeCloseTo(0.15);
    const args = streamText.mock.calls[0][0] as { maxOutputTokens: number };
    expect(args.maxOutputTokens).toBeGreaterThan(5_000);
  });

  it("repairs an answer written into the MCQ option field", async () => {
    const misplaced = { ...solverOutput("", false), answerChoice: "v = 60 cm" };
    install({
      classification: classification({ questionType: "subjective", needsVisual: false, visualTypes: [] }),
      solves: [misplaced],
    });
    const { result } = await run();
    expect(result.solution!.finalAnswer).toBe("v = 60 cm");
    expect(result.solution!.answerChoice).toBeNull();
  });

  it("never reserves past the cap, even with every agent running", async () => {
    // Every call reports exactly its worst case: the cap must still hold.
    for (const difficulty of [1, 3, 5]) {
      generateText.mockReset();
      streamText.mockReset();
      install({
        classification: classification({ difficulty }),
        solves: [solverOutput("$9.8$"), solverOutput("$4.9$")],
        check: wrong,
      });
      const budget = new Budget(0.05);
      const reserve = budget.reserve.bind(budget);
      let peak = 0;
      budget.reserve = (usd: number) => {
        const r = reserve(usd);
        peak = Math.max(peak, 0.05 - budget.remaining);
        return r;
      };
      await runSolve({ image, emit: () => {}, budget });
      expect(peak).toBeLessThanOrEqual(0.05 + 1e-9);
      expect(budget.spent).toBeLessThanOrEqual(0.05);
    }
  });

  it("solves a typed question with no image part anywhere, and passes the instruction to intake", async () => {
    install({ classification: classification({ needsVisual: false, visualTypes: [] }), solves: [solverOutput("$4.9$ m/s²")], check: correct });
    await runSolve({ image: null, text: "A 2 kg block on a 30° incline…", instruction: "Explain in Hinglish", emit: () => {}, budget: new Budget(0.05) });
    const intake = generateText.mock.calls[0][0] as { messages: { content: { type: string; text?: string }[] }[] };
    const parts = intake.messages[0].content;
    expect(parts.some((p) => p.type === "file")).toBe(false);
    expect(parts[0].text).toContain("typed below");
    expect(parts[0].text).toContain("<<<Explain in Hinglish>>>");
    const solver = streamText.mock.calls[0][0] as { messages: { content: { type: string; text?: string }[] }[] };
    expect(solver.messages[0].content.some((p) => p.type === "file")).toBe(false);
    expect(solver.messages[0].content[0].text).toContain("THIS TEXT IS AUTHORITATIVE");
    expect(solver.messages[0].content[0].text).toContain("Explain in Hinglish");
  });

  it("skips intake entirely for a student-corrected transcript", async () => {
    install({ classification: classification(), solves: [solverOutput("$4.9$ m/s²")], check: correct });
    const edited = classification({ questionText: "A 3 kg block…", needsVisual: false, visualTypes: [] });
    const events: SolveEvent[] = [];
    const r = await runSolve({ image, classificationOverride: edited, emit: (e) => events.push(e), budget: new Budget(0.05) });
    // Only the checker went through generateText; intake never ran.
    expect(generateText.mock.calls.every((c) => !(c[0] as { system: string }).system.startsWith(prompts.CLASSIFIER_SYSTEM))).toBe(true);
    expect(r.meta.classifierModel).toBe("student-edited transcript");
    expect((events[0] as { classification: { questionText: string } }).classification.questionText).toBe("A 3 kg block…");
    const solver = streamText.mock.calls[0][0] as { messages: { content: { type: string; text?: string }[] }[] };
    expect(solver.messages[0].content[0].text).toContain("A 3 kg block…");
  });

  it("charges through onClassified before any solver money is spent, and a throw stops the solve", async () => {
    install({ classification: classification(), solves: [solverOutput("$4.9$ m/s²")], check: correct });
    await expect(
      runSolve({
        image,
        emit: () => {},
        budget: new Budget(0.05),
        onClassified: async () => {
          throw new Error("no credits");
        },
      }),
    ).rejects.toThrow("no credits");
    expect(streamText).not.toHaveBeenCalled();
  });
});
