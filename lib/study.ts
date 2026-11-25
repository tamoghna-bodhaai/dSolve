import { NoObjectGeneratedError, Output, streamText } from "ai";
import { z } from "zod";
import { Budget, type CallRecord, type CallRole } from "./budget";
import { cfgEffort, cfgInt, cfgUsd, reasoningTokens } from "./config";
import { affordableOutputTokens, costOf, estimateTokens, worstCaseCost } from "./models";
import { openrouter } from "./openrouter";
import {
  DIFFICULTY_LABEL,
  FORMAT_LABEL,
  MAX_PRACTICE_COUNT,
  MIN_PRACTICE_COUNT,
  type PartialPracticeQuestion,
  type PracticeRequest,
  PracticeSetSchema,
  type QuestionFormat,
  normalizePracticeQuestion,
  originalFormat,
} from "./practice";
import { practiceModels, tutorModels } from "./router";
import { ClassificationSchema, type Classification } from "./schemas";

/**
 * After the solve: the tutor (explain a step, answer follow-ups) and the
 * practice-set writer. Framework-free like `pipeline.ts`, so the route
 * handlers stay thin.
 *
 * Both run on their own small budget, separate from the solve's — a doubt
 * asked an hour later should not be refused because the original solve spent
 * its cap.
 */

/* ------------------------------------------------------------------ input */

/** The solution as the client sends it back: diagrams stripped, all text. */
export const StudyContextSchema = z.object({
  classification: ClassificationSchema.pick({
    subject: true,
    topic: true,
    level: true,
    difficulty: true,
    questionType: true,
    questionText: true,
    options: true,
  }),
  solution: z.object({
    restatement: z.string().default(""),
    given: z.array(z.string()).default([]),
    find: z.string().default(""),
    approach: z.string().default(""),
    steps: z.array(z.object({ title: z.string(), body: z.string() })).default([]),
    finalAnswer: z.string().default(""),
    answerChoice: z.string().nullable().default(null),
  }),
});
export type StudyContext = z.infer<typeof StudyContextSchema>;

export const TutorRequestSchema = z.object({
  context: StudyContextSchema,
  /** The saved solve this is about, for usage records. */
  solveId: z.string().max(40).nullish(),
  /** "step" explains one step; "followup" answers the last user message. */
  mode: z.enum(["step", "followup"]),
  stepIndex: z.number().int().min(0).max(40).optional(),
  depth: z.enum(["simpler", "deeper"]).default("simpler"),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(6_000) }))
    .max(20)
    .default([]),
});
export type TutorRequest = z.infer<typeof TutorRequestSchema>;

export const PracticeRequestSchema = z.object({
  context: StudyContextSchema,
  solveId: z.string().max(40).nullish(),
  difficulty: z.number().int().min(1).max(5),
  format: z.enum(["original", "mcq", "multi", "numerical", "integer", "subjective", "mixed"]),
  count: z.number().int().min(MIN_PRACTICE_COUNT).max(MAX_PRACTICE_COUNT),
});

/* ---------------------------------------------------------------- budgets */

export const tutorBudgetUsd = () => cfgUsd("DSOLVE_TUTOR_BUDGET_USD");
export const practiceBudgetUsd = () => cfgUsd("DSOLVE_PRACTICE_BUDGET_USD");

export class StudyBudgetError extends Error {
  constructor() {
    super("This request is too large for its budget. Try fewer questions or a shorter message.");
    this.name = "StudyBudgetError";
  }
}

function readCost(providerMetadata: unknown): number | undefined {
  const c = (providerMetadata as { openrouter?: { usage?: { cost?: unknown } } })?.openrouter?.usage?.cost;
  return typeof c === "number" ? c : undefined;
}

export function record(role: CallRole, model: string, started: number, usage?: { inputTokens?: number; outputTokens?: number }, providerMetadata?: unknown, failed?: string): CallRecord {
  const reported = readCost(providerMetadata);
  return {
    role,
    model,
    ms: Date.now() - started,
    inputTokens: usage?.inputTokens,
    outputTokens: usage?.outputTokens,
    cost: reported ?? costOf(model, usage?.inputTokens ?? 0, usage?.outputTokens ?? 0),
    estimated: reported === undefined,
    ...(failed ? { failed } : {}),
  };
}

/**
 * Splits a cap between reasoning and visible output, priced on the most
 * expensive model in the chain. Reasoning is billed as output.
 */
export function plan(models: string[], inputTokens: number, capUsd: number, want: { reasoning: number; output: number }) {
  const total = affordableOutputTokens(models, inputTokens, capUsd);
  if (total < want.output * 0.5) return null;
  const output = Math.min(want.output, Math.floor(total * 0.6));
  const reasoning = Math.max(0, Math.min(want.reasoning, total - output));
  return { maxOutputTokens: output + reasoning, reasoningTokens: reasoning, worstCaseUsd: worstCaseCost(models, inputTokens, output + reasoning) };
}

/* ---------------------------------------------------------------- prompts */

const LEVEL_NAME: Record<Classification["level"], string> = {
  school: "school (class 6-10)",
  board: "class 11-12 boards",
  "jee-main": "JEE Main",
  neet: "NEET",
  "jee-advanced": "JEE Advanced",
};

export function contextBlock(ctx: StudyContext): string {
  const c = ctx.classification;
  const s = ctx.solution;
  const opts = c.options.length ? `\nOptions:\n${c.options.map((o, i) => `(${String.fromCharCode(65 + i)}) ${o}`).join("\n")}` : "";
  const steps = s.steps.map((st, i) => `Step ${i + 1} — ${st.title}\n${st.body}`).join("\n\n");
  return `<question subject="${c.subject}" topic="${c.topic}" level="${LEVEL_NAME[c.level]}" difficulty="${c.difficulty}/5" type="${c.questionType}">
${c.questionText}${opts}
</question>

<solution>
Restatement: ${s.restatement}
Given: ${s.given.join("; ")}
Find: ${s.find}
Approach: ${s.approach}

${steps}

Final answer: ${s.answerChoice ? `(${s.answerChoice}) ` : ""}${s.finalAnswer}
</solution>`;
}

export const TUTOR_SYSTEM = `You are a patient, sharp tutor for Indian school and competitive-exam students (class 6-12, JEE, NEET). A student has just read the worked solution below and has a doubt.

How to answer:
- Answer the doubt actually asked, directly, in the first sentence. Then explain.
- Be brief: usually 60-180 words. Use short paragraphs or a short list. No preamble like "Great question".
- Write Markdown with all mathematics as LaTeX ($…$ inline, $$…$$ display, each display block on its own lines).
- Match the student's level. Use the notation and conventions of the solution they read.
- If the student's premise is wrong, say so kindly and show why.
- If the doubt reveals the solution itself has an error, say so plainly and give the correction.
- Name quantities exactly, never by a neighbouring concept: kinetic friction is not "maximum static friction", weight is not mass, speed is not velocity, heat is not temperature. If the solution assumed something (such as μk = μs), say it is an assumption rather than a fact.
- If asked something unrelated to studying, steer back to the question in one line.`;

const STEP_SIMPLER = `Explain ONLY step STEP_N of the solution, for a student who did not follow it.
- Say in plain words what this step is doing and why it is the next move.
- Unpack any line that jumps: show the missing algebra or the reason a term appears or disappears.
- Name the rule being used and, if useful, give a one-line everyday intuition.
- Do not re-solve the whole question or restate other steps beyond one linking sentence.`;

const STEP_DEEPER = `Go deeper on step STEP_N of the solution, for a strong student preparing for competitive exams.
- Explain why this step is valid: the assumptions it relies on and when they would fail.
- Give the general principle behind it and one faster method or exam shortcut if one exists.
- Mention one variation of the question that would change this step, and how.
- Do not re-solve the whole question.`;

export const PRACTICE_SYSTEM = `You write original practice questions for Indian school and competitive-exam students (class 6-12, JEE Main, JEE Advanced, NEET), modelled on a question the student just solved.

Rules:
- Test the SAME core concept as the original, but each question must be genuinely new: different numbers, a different physical or mathematical situation, or a different angle on the idea. Never copy the original, and never make two questions that differ only in their numbers.
- Hit the requested difficulty on this scale: 1 = one-step recall or substitution, 2 = two steps, 3 = multi-step standard method, 4 = non-obvious insight or combines topics, 5 = JEE Advanced hardest.
- Use the requested format exactly. 'mcq': four options, exactly one correct. 'multi': four options, one or more correct (JEE Advanced style) — vary how many are correct across questions. 'numerical': answer is a decimal number in the stated unit. 'integer': answer is a whole number (JEE integer type), choose values so it comes out exact. 'subjective': a short-answer, proof or derivation question marked by the student.
- Solve each question COMPLETELY in 'steps' BEFORE you write finalAnswer, correctOptions or numericAnswer, and take the key from that working. A wrong answer key is the worst possible failure — if a question does not come out cleanly, change the question.
- For MCQs, make the distractors the answers students get from real mistakes (a dropped factor, a sign error, sin for cos), never random values. Place the correct option at varied positions. Name each distractor's mistake in optionTraps, so a student who picks it is told what went wrong without being given the answer.
- Use standard values (g = 9.8 m/s² unless stated) and give every value the question needs. The question must be solvable from its own text alone, with no figure.
- All mathematics as LaTeX ($…$ inline, $$…$$ display).`;

function practiceInstruction(ctx: StudyContext, req: PracticeRequest): string {
  const lines: string[] = [];
  const formatFor = (f: PracticeRequest["format"]): string => {
    if (f === "original") {
      const o: QuestionFormat = originalFormat(ctx.classification);
      return `${FORMAT_LABEL[o]} ('${o}') — the same format as the original`;
    }
    if (f === "mixed") return "a mix of formats — vary them across the set, choosing from 'mcq', 'multi', 'numerical' and 'integer'";
    return `${FORMAT_LABEL[f]} ('${f}')`;
  };
  lines.push(`Write exactly ${req.count} practice question${req.count === 1 ? "" : "s"} modelled on the original below.`);
  lines.push(`Difficulty: ${req.difficulty}/5 (${DIFFICULTY_LABEL[req.difficulty]}). The original was ${ctx.classification.difficulty}/5.`);
  lines.push(`Format: ${formatFor(req.format)}.`);
  lines.push(`Level: ${LEVEL_NAME[ctx.classification.level]}, topic: ${ctx.classification.topic}.`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ tutor */

/**
 * Streams the tutor's reply as plain markdown text. Yields text deltas; the
 * call record is returned when the generator finishes.
 */
export async function* runTutor(req: TutorRequest, signal?: AbortSignal): AsyncGenerator<string, CallRecord | null> {
  const models = tutorModels();
  const budget = new Budget(tutorBudgetUsd());
  const base = contextBlock(req.context);

  let messages: { role: "user" | "assistant"; content: string }[];
  if (req.mode === "step") {
    const i = req.stepIndex ?? 0;
    if (i >= req.context.solution.steps.length) throw new Error("That step does not exist.");
    const ask = (req.depth === "deeper" ? STEP_DEEPER : STEP_SIMPLER).replace("STEP_N", String(i + 1));
    messages = [{ role: "user", content: `${base}\n\n${ask}` }];
  } else {
    const turns = req.messages.slice(-10);
    if (!turns.length || turns[turns.length - 1].role !== "user") throw new Error("Ask a question first.");
    // The solution rides along on the first turn only.
    messages = turns.map((m, i) =>
      i === 0 ? { role: m.role, content: `${base}\n\nThe student asks:\n${m.content}` } : m,
    );
  }

  const inputTokens = estimateTokens(TUTOR_SYSTEM) + messages.reduce((n, m) => n + estimateTokens(m.content), 0);
  const p = plan(models, inputTokens, budget.cap, { reasoning: cfgInt("DSOLVE_TUTOR_REASONING"), output: cfgInt("DSOLVE_TUTOR_OUTPUT") });
  if (!p) throw new StudyBudgetError();
  const reservation = budget.reserve(p.worstCaseUsd);
  if (!reservation) throw new StudyBudgetError();
  const started = Date.now();

  const result = streamText({
    model: openrouter().chat(models[0], {
      models: models.length > 1 ? models : undefined,
      reasoning: reasoningTokens(p.reasoningTokens),
      usage: { include: true },
    }),
    maxOutputTokens: p.maxOutputTokens,
    system: TUTOR_SYSTEM,
    messages,
    abortSignal: signal,
  });

  for await (const delta of result.textStream) if (delta) yield delta;

  const step = await result.finalStep;
  const call = record("tutor", step.response?.modelId ?? models[0], started, step.usage, step.providerMetadata);
  budget.settle(reservation, call);
  return call;
}

/* --------------------------------------------------------------- practice */

/**
 * Streams a practice set. Yields the questions as they are written (partial),
 * then returns the normalised set and the call record.
 */
export async function* runPractice(
  ctx: StudyContext,
  req: PracticeRequest,
  signal?: AbortSignal,
): AsyncGenerator<PartialPracticeQuestion[], { questions: ReturnType<typeof normalizePracticeQuestion>[]; call: CallRecord }> {
  const models = practiceModels();
  // The cap is sized for a set of five; bigger sets get proportionally more,
  // or the planner would squeeze a ten-question set into five questions'
  // worth of output and it would be cut off mid-JSON.
  const budget = new Budget(practiceBudgetUsd() * Math.max(1, req.count / 5));
  const prompt = `${practiceInstruction(ctx, req)}\n\n<original>\n${contextBlock(ctx)}\n</original>`;
  const schemaTokens = estimateTokens(JSON.stringify(z.toJSONSchema(PracticeSetSchema, { io: "input", unrepresentable: "any" })));
  const inputTokens = estimateTokens(PRACTICE_SYSTEM) + estimateTokens(prompt) + schemaTokens;

  // ~1,100 visible tokens per question with its worked solution. Reasoning is
  // asked for at low effort, and everything the cap allows beyond the visible
  // output is left as headroom for it: measured 2026-11-24, gemini-3.8-flash
  // given a reasoning max_tokens of 8,400 spent 11,805 on reasoning and was
  // cut off mid-JSON. The schema already makes it show its working in
  // `steps` before the key, so heavy hidden thinking buys little here.
  const want = {
    output: cfgInt("DSOLVE_PRACTICE_OUTPUT_BASE") + req.count * cfgInt("DSOLVE_PRACTICE_OUTPUT_PER_QUESTION"),
    reasoning: cfgInt("DSOLVE_PRACTICE_REASONING"),
  };
  const p = plan(models, inputTokens, budget.cap, want);
  if (!p) throw new StudyBudgetError();
  const reservation = budget.reserve(p.worstCaseUsd);
  if (!reservation) throw new StudyBudgetError();
  const started = Date.now();

  try {
    const result = streamText({
      model: openrouter().chat(models[0], {
        models: models.length > 1 ? models : undefined,
        reasoning: { effort: cfgEffort("DSOLVE_PRACTICE_EFFORT") },
        usage: { include: true },
      }),
      maxOutputTokens: p.maxOutputTokens,
      output: Output.object({ schema: PracticeSetSchema }),
      system: PRACTICE_SYSTEM,
      prompt,
      abortSignal: signal,
    });

    for await (const partial of result.partialOutputStream) {
      yield ((partial as { questions?: PartialPracticeQuestion[] }).questions ?? []).filter(Boolean);
    }

    const output = (await result.output) as z.infer<typeof PracticeSetSchema>;
    const step = await result.finalStep;
    const call = record("practice", step.response?.modelId ?? models[0], started, step.usage, step.providerMetadata);
    budget.settle(reservation, call);
    const questions = output.questions.slice(0, req.count).map(normalizePracticeQuestion);
    if (!questions.length) throw new Error("No questions were written.");
    return { questions, call };
  } catch (err) {
    if (NoObjectGeneratedError.isInstance(err)) {
      console.warn(`[practice] malformed: finish=${err.finishReason} usage=${JSON.stringify(err.usage)} cause=${String(err.cause).slice(0, 300)} text=${err.text?.slice(-300)}`);
      throw new Error("The practice set came back malformed. Try again.");
    }
    throw err;
  }
}
