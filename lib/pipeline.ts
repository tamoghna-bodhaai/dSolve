import { NoObjectGeneratedError, Output, generateText, streamText } from "ai";
import { z } from "zod";
import { Budget, type CallRecord, type CallRole, type Reservation, maxBilledQuestions } from "./budget";
import type { CheckResult, PartialSolution, SolveEvent, SolveMeta } from "./events";
import { IMAGE_TOKENS, costOf, estimateTokens, worstCaseCost } from "./models";
import { cfgEffort, cfgInt, cfgRatio, reasoningTokens } from "./config";
import { openrouter } from "./openrouter";
import {
  CHECKER_SYSTEM,
  CLASSIFIER_SYSTEM,
  INTAKE_INPUT_RULES,
  DIAGRAM_SYSTEM,
  SOLVER_DIAGRAM_RULES,
  SOLVER_SYSTEM,
  checkerContext,
  diagramContext,
  intakeRequest,
  solverContext,
} from "./prompts";
import {
  type Route,
  type SolvePlan,
  checkerModel,
  classifierModel,
  diagramModels,
  escalationRoute,
  planSolve,
  selectRoute,
} from "./router";
import {
  type Check,
  CheckSchema,
  type Classification,
  ClassificationSchema,
  type DiagramRequest,
  type Solution,
  SolverOutputSchema,
  SolverOutputWithDiagramsSchema,
  type SolverOutput,
  type Visual,
  VISUAL_TYPES,
  VisualSchema,
  diagramSchema,
  makeVisual,
  normalizeAnswer,
  normalizeClassification,
} from "./schemas";

/**
 * The solve pipeline, shared by `app/api/solve/route.ts` and
 * `scripts/solve.ts`. Keeping it framework-free is what lets the CLI exercise
 * the exact code path the webapp uses.
 *
 * Four agents, one budget:
 *
 *   intake    cheap vision model: transcribe, classify, decide if diagrams help
 *   solver    routed by difficulty and budget; writes the steps, and, when
 *             diagrams are allowed, a short request on any step that needs one
 *   diagrams  one cheap call per request, started the moment that step has
 *             finished streaming, each sent only its own diagram type's schema
 *   checker   cheap model of a different family re-derives single-answer
 *             questions; a confident disagreement buys a stronger re-solve
 *             if the budget still allows it
 *
 * Every call reserves its worst case on the `Budget` before starting and
 * settles to the cost OpenRouter reports, so the total cannot pass the cap.
 */

export interface ImageInput {
  /** Base64 payload with no data-URL prefix. */
  base64: string;
  /** e.g. "image/jpeg". */
  mediaType: string;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export class ImageTooLargeError extends Error {
  constructor(bytes: number) {
    super(
      `Image is ${(bytes / 1024 / 1024).toFixed(1)}MB; the limit is ${MAX_IMAGE_BYTES / 1024 / 1024}MB. Retake the photo or let the client downscale it first.`,
    );
    this.name = "ImageTooLargeError";
  }
}

export class NoQuestionFoundError extends Error {
  constructor() {
    super("No question found in that image. Make sure the question is in frame and in focus.");
    this.name = "NoQuestionFoundError";
  }
}

/** Accepts a `data:` URL or a bare base64 string. */
export function parseImageInput(input: string, fallbackMediaType = "image/jpeg"): ImageInput {
  const match = /^data:([^;,]+);base64,([\s\S]*)$/.exec(input);
  const mediaType = match ? match[1] : fallbackMediaType;
  const base64 = match ? match[2] : input;

  if (!mediaType.startsWith("image/")) {
    throw new Error(`Expected an image, got "${mediaType}".`);
  }
  // base64 encodes 3 bytes per 4 chars.
  const bytes = Math.floor((base64.length * 3) / 4);
  if (bytes > MAX_IMAGE_BYTES) throw new ImageTooLargeError(bytes);
  if (bytes === 0) throw new Error("The uploaded image is empty.");

  return { base64, mediaType };
}

/**
 * The image, as a message part.
 *
 * A `file` part, not the older `image` part: the latter is deprecated in AI
 * SDK 7 and warns on every call.
 */
const imageParts = (image: ImageInput | null) =>
  image ? [{ type: "file", data: image.base64, mediaType: image.mediaType } as const] : [];

/* -------------------------------------------------------------------------- */
/* Cost accounting                                                            */
/* -------------------------------------------------------------------------- */

/** Pulls OpenRouter's usage accounting out of provider metadata, defensively. */
function readCost(providerMetadata: unknown): number | undefined {
  const usage = (providerMetadata as { openrouter?: { usage?: { cost?: unknown } } })?.openrouter
    ?.usage?.cost;
  return typeof usage === "number" ? usage : undefined;
}

interface Usage {
  inputTokens?: number;
  outputTokens?: number;
}

/** The reported cost when there is one, else tokens × list price. */
function callRecord(args: {
  role: CallRole;
  model: string;
  started: number;
  usage?: Usage;
  providerMetadata?: unknown;
  failed?: string;
}): CallRecord {
  const reported = readCost(args.providerMetadata);
  const inputTokens = args.usage?.inputTokens;
  const outputTokens = args.usage?.outputTokens;
  return {
    role: args.role,
    model: args.model,
    ms: Date.now() - args.started,
    inputTokens,
    outputTokens,
    cost: reported ?? costOf(args.model, inputTokens ?? 0, outputTokens ?? 0),
    estimated: reported === undefined,
    ...(args.failed ? { failed: args.failed } : {}),
  };
}

/** For a call that never reported usage (aborted, or a provider error). */
const unknownCallRecord = (role: CallRole, model: string, started: number, cost: number, failed: string): CallRecord => ({
  role,
  model,
  ms: Date.now() - started,
  cost,
  estimated: true,
  failed,
});

const describeError = (err: unknown) =>
  NoObjectGeneratedError.isInstance(err)
    ? `output did not match the schema${err.finishReason ? ` (finish: ${err.finishReason})` : ""}`
    : err instanceof Error
      ? err.message
      : String(err);

const isAbort = (err: unknown, signal?: AbortSignal) =>
  signal?.aborted || (err instanceof Error && /abort/i.test(err.name));

/** Schema token counts are fixed per schema; compute each once. */
const schemaTokenCache = new WeakMap<z.ZodType, number>();
function schemaTokens(schema: z.ZodType): number {
  let n = schemaTokenCache.get(schema);
  if (n === undefined) {
    n = estimateTokens(JSON.stringify(z.toJSONSchema(schema, { io: "input", unrepresentable: "any" })));
    schemaTokenCache.set(schema, n);
  }
  return n;
}

/* -------------------------------------------------------------------------- */
/* Agent 1 — intake                                                           */
/* -------------------------------------------------------------------------- */


export async function classify(
  input: ImageInput | { text: string },
  signal?: AbortSignal,
  instruction = "",
): Promise<{ classification: Classification; call: CallRecord }> {
  const model = classifierModel();
  const started = Date.now();

  const result = await generateText({
    model: openrouter().chat(model, {
      reasoning: { effort: cfgEffort("DSOLVE_INTAKE_EFFORT") },
      usage: { include: true },
    }),
    // Bounds the intake call; a transcription plus tags is well under this.
    maxOutputTokens: cfgInt("DSOLVE_INTAKE_MAX_OUTPUT"),
    output: Output.object({ schema: ClassificationSchema }),
    system: CLASSIFIER_SYSTEM + INTAKE_INPUT_RULES,
    abortSignal: signal,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: intakeRequest({ typed: "text" in input ? input.text : null, instruction }) },
          ...imageParts("text" in input ? null : input),
        ],
      },
    ],
  });

  return {
    classification: normalizeClassification(result.output),
    call: callRecord({
      role: "intake",
      model: result.response?.modelId ?? model,
      started,
      usage: result.usage,
      providerMetadata: result.providerMetadata,
    }),
  };
}

/* -------------------------------------------------------------------------- */
/* Agent 3 — diagrams                                                         */
/* -------------------------------------------------------------------------- */

/** Per question. Admin-tunable (see `lib/config.ts`). */
export const maxDiagrams = () => cfgInt("DSOLVE_MAX_DIAGRAMS");
/** Fewer on the hard tier, so the solver keeps more of the budget. */
export const maxDiagramsHard = () => cfgInt("DSOLVE_MAX_DIAGRAMS_HARD");

// Successful diagrams measured 350–770 output tokens; one hit 2,000 and was
// truncated, so the default leaves generous headroom. Only the reservation
// grows, not spend.
const diagramMaxOutput = () => cfgInt("DSOLVE_DIAGRAM_MAX_OUTPUT");
const diagramReasoning = () => cfgInt("DSOLVE_DIAGRAM_REASONING");

/**
 * Worst-case cost of one diagram call, for planning the solver's allowance
 * before any diagram has been requested. The exact figure is reserved per call.
 */
export function diagramReserveUsd(): number {
  const input =
    estimateTokens(DIAGRAM_SYSTEM) + 1_500 /* schema + question + step */ + IMAGE_TOKENS;
  return worstCaseCost(diagramModels(), input, diagramMaxOutput());
}

async function drawDiagram(args: {
  image: ImageInput | null;
  classification: Classification;
  step: { title: string; body: string };
  request: DiagramRequest;
  budget: Budget;
  reservation: Reservation;
  signal: AbortSignal;
}): Promise<Visual | null> {
  const { request, budget, reservation, signal } = args;
  const models = diagramModels();
  const started = Date.now();

  try {
    const schema = diagramSchema(request.type);
    const result = await generateText({
      model: openrouter().chat(models[0], {
        models: models.length > 1 ? models : undefined,
        reasoning: reasoningTokens(diagramReasoning()),
        usage: { include: true },
      }),
      maxOutputTokens: diagramMaxOutput(),
      output: Output.object({ schema }),
      system: DIAGRAM_SYSTEM,
      abortSignal: signal,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: diagramContext({
                questionText: args.classification.questionText,
                stepTitle: args.step.title,
                stepBody: args.step.body,
                type: request.type,
                brief: request.brief,
              }),
            },
            ...imageParts(args.image),
          ],
        },
      ],
    });

    budget.settle(
      reservation,
      callRecord({
        role: "diagram",
        model: result.response?.modelId ?? models[0],
        started,
        usage: result.usage,
        providerMetadata: result.providerMetadata,
      }),
    );

    const out = result.output as Record<string, unknown> & { caption: string };
    const visual = makeVisual(request.type, out.caption, out[request.type] as never);
    // The renderer re-validates too; checking here means a bad spec is
    // reported as a failed diagram rather than silently drawing nothing.
    return VisualSchema.safeParse(visual).success ? visual : null;
  } catch (err) {
    if (isAbort(err, signal)) {
      budget.settle(reservation, unknownCallRecord("diagram", models[0], started, reservation.usd, "aborted"));
      return null;
    }
    const usage = NoObjectGeneratedError.isInstance(err) ? err.usage : undefined;
    budget.settle(
      reservation,
      usage
        ? callRecord({ role: "diagram", model: models[0], started, usage, failed: describeError(err) })
        : unknownCallRecord("diagram", models[0], started, 0, describeError(err)),
    );
    console.warn(`[solve] diagram for "${args.step.title}" failed: ${describeError(err)}`);
    return null;
  }
}

/**
 * Runs the diagram agents for one solver attempt.
 *
 * `offer` is called for each step as soon as it has finished streaming; it
 * starts that step's diagram if one was requested, the cap allows, and the
 * budget can still afford it. `abort` stops everything for an attempt being
 * thrown away and guarantees none of its diagrams reach the client.
 */
class DiagramRunner {
  private readonly jobs = new Map<number, Promise<Visual | null>>();
  private readonly reservations: Reservation[] = [];
  private readonly controller = new AbortController();
  private active = true;

  constructor(
    private readonly ctx: {
      image: ImageInput | null;
      classification: Classification;
      budget: Budget;
      emit: (e: SolveEvent) => void;
      max: number;
      signal?: AbortSignal;
    },
  ) {
    ctx.signal?.addEventListener("abort", () => this.controller.abort());
  }

  offer(index: number, step: { title?: string; body?: string; diagram?: Partial<DiagramRequest> | null }) {
    if (!this.active || this.jobs.has(index)) return;
    const d = step.diagram;
    if (!d?.type || !d.brief || !step.title || !VISUAL_TYPES.includes(d.type)) return;

    if (this.jobs.size >= this.ctx.max) {
      this.fail(index, "diagram cap reached");
      return;
    }
    const reservation = this.ctx.budget.reserve(diagramReserveUsd());
    if (!reservation) {
      this.fail(index, "no budget left for a diagram");
      return;
    }
    this.reservations.push(reservation);

    const job = drawDiagram({
      image: this.ctx.image,
      classification: this.ctx.classification,
      step: { title: step.title, body: step.body ?? "" },
      request: { type: d.type, brief: d.brief },
      budget: this.ctx.budget,
      reservation,
      signal: this.controller.signal,
    }).then((visual) => {
      if (this.active) {
        this.ctx.emit(visual ? { t: "visual", step: index, visual } : { t: "visual-failed", step: index });
      }
      return visual;
    });
    this.jobs.set(index, job);
  }

  private fail(index: number, why: string) {
    this.jobs.set(index, Promise.resolve(null));
    console.warn(`[solve] skipping diagram for step ${index + 1}: ${why}`);
    this.ctx.emit({ t: "visual-failed", step: index });
  }

  get requested() {
    return this.jobs.size;
  }

  /** Budget held by diagrams still in flight; returned if they are aborted. */
  get outstandingUsd() {
    return this.reservations.reduce((sum, r) => sum + (r.settled ? 0 : r.usd), 0);
  }

  async results(): Promise<Map<number, Visual | null>> {
    const out = new Map<number, Visual | null>();
    for (const [i, job] of this.jobs) out.set(i, await job);
    return out;
  }

  async abort() {
    this.active = false;
    this.controller.abort();
    await Promise.allSettled(this.jobs.values());
  }
}

/* -------------------------------------------------------------------------- */
/* Agent 2 — solver                                                           */
/* -------------------------------------------------------------------------- */

export class BudgetExceededError extends Error {
  constructor(public readonly remainingUsd: number) {
    super(
      `Not enough budget left to solve this question ($${remainingUsd.toFixed(4)} remaining). Raise DSOLVE_BUDGET_USD to allow more.`,
    );
    this.name = "BudgetExceededError";
  }
}

/** What the solver is told beyond the classification: how the question arrived and what the student asked for. */
export interface PromptExtras {
  instruction: string;
  hasPhoto: boolean;
  maxQuestions: number;
}

const NO_EXTRAS: PromptExtras = { instruction: "", hasPhoto: true, maxQuestions: Number.POSITIVE_INFINITY };

function solverPrompt(c: Classification, maxDiagrams: number, extras: PromptExtras = NO_EXTRAS) {
  const withDiagrams = maxDiagrams > 0;
  const schema = withDiagrams ? SolverOutputWithDiagramsSchema : SolverOutputSchema;
  const system = withDiagrams
    ? SOLVER_SYSTEM + SOLVER_DIAGRAM_RULES.replace("MAX_DIAGRAMS", String(maxDiagrams))
    : SOLVER_SYSTEM;
  const context = solverContext(c, extras);
  return {
    schema,
    system,
    context,
    promptTokens: estimateTokens(system) + estimateTokens(context) + schemaTokens(schema),
  };
}

/** Per question; a photo of several questions gets more, up to a ceiling. */
const maxDiagramsFor = (c: Classification, route: Route) =>
  c.needsVisual
    ? Math.min(
        (route.tier === "hard" ? maxDiagramsHard() : maxDiagrams()) * c.questionCount,
        cfgInt("DSOLVE_MAX_DIAGRAMS_PER_PHOTO"),
      )
    : 0;

/** The plan `runSolver` would make for these candidates, or null if unaffordable. */
function planFor(c: Classification, route: Route, availableUsd: number, holdBackUsd: number, extras: PromptExtras = NO_EXTRAS) {
  const maxDiagrams = maxDiagramsFor(c, route);
  return planSolve({
    route,
    promptTokens: solverPrompt(c, maxDiagrams, extras).promptTokens,
    allowanceUsd: availableUsd - maxDiagrams * diagramReserveUsd() - holdBackUsd,
    questionCount: c.questionCount,
  });
}

interface Attempt {
  output: SolverOutput;
  model: string;
  diagrams: DiagramRunner;
}

/**
 * One solver attempt, retried down the candidate list on a schema failure.
 *
 * Two layers of resilience for two different failures: OpenRouter's `models`
 * array covers provider errors and rate limits inside a single request; the
 * loop here covers a model returning malformed output, which OpenRouter
 * cannot see. Each retry is re-planned against what is left of the budget.
 */
async function runSolver(args: {
  image: ImageInput | null;
  extras: PromptExtras;
  classification: Classification;
  route: Route;
  budget: Budget;
  emit: (e: SolveEvent) => void;
  signal?: AbortSignal;
  /** Extra budget to keep back for agents that run after the solver. */
  holdBackUsd: number;
  /** Sent before streaming starts, when this replaces an earlier attempt. */
  restartReason?: string;
  onAttemptFailed?: (model: string) => void;
}): Promise<Attempt | null> {
  const { image, classification: c, route, budget, emit, signal, extras } = args;
  const maxDiagrams = maxDiagramsFor(c, route);
  const prompt = solverPrompt(c, maxDiagrams, extras);
  let restartReason = args.restartReason;
  let lastError: unknown = null;

  for (let start = 0; start < route.models.length; start++) {
    const candidates = route.models.slice(start);
    const plan: SolvePlan | null = planFor(c, { ...route, models: candidates }, budget.remaining, args.holdBackUsd, extras);
    if (!plan) {
      if (start === 0 && !args.restartReason) throw new BudgetExceededError(budget.remaining);
      return null; // a retry or escalation the budget cannot cover
    }
    const reservation = budget.reserve(plan.worstCaseUsd);
    if (!reservation) return null;

    if (restartReason) emit({ t: "restart", reason: restartReason });

    const diagrams = new DiagramRunner({ image, classification: c, budget, emit, max: maxDiagrams, signal });
    const started = Date.now();

    try {
      const result = streamText({
        model: openrouter().chat(candidates[0], {
          models: candidates.length > 1 ? candidates : undefined,
          reasoning: reasoningTokens(plan.reasoningTokens),
          usage: { include: true },
        }),
        maxOutputTokens: plan.maxOutputTokens,
        output: Output.object({ schema: prompt.schema }),
        system: prompt.system,
        abortSignal: signal,
        messages: [
          {
            role: "user",
            content: [{ type: "text", text: prompt.context }, ...imageParts(image)],
          },
        ],
      });

      for await (const partial of result.partialOutputStream) {
        emit({ t: "partial", solution: partial as PartialSolution });
        // A step is finished once the next one has begun: start its diagram
        // now rather than after the whole solution.
        const steps = (partial.steps ?? []) as Parameters<DiagramRunner["offer"]>[1][];
        for (let i = 0; i < steps.length - 1; i++) if (steps[i]) diagrams.offer(i, steps[i]);
      }

      const output = normalizeAnswer((await result.output) as SolverOutput, c.questionType);
      const step = await result.finalStep;
      const model = step.response?.modelId ?? candidates[0];
      budget.settle(
        reservation,
        callRecord({ role: "solver", model, started, usage: step.usage, providerMetadata: step.providerMetadata }),
      );
      output.steps.forEach((s, i) => diagrams.offer(i, s));
      return { output, model, diagrams };
    } catch (err) {
      await diagrams.abort();
      if (isAbort(err, signal)) {
        budget.settle(reservation, unknownCallRecord("solver", candidates[0], started, reservation.usd, "aborted"));
        throw err;
      }
      const usage = NoObjectGeneratedError.isInstance(err) ? err.usage : undefined;
      budget.settle(
        reservation,
        usage
          ? callRecord({ role: "solver", model: candidates[0], started, usage, failed: describeError(err) })
          : unknownCallRecord("solver", candidates[0], started, 0, describeError(err)),
      );
      lastError = err;
      console.warn(`[solve] solver ${candidates[0]} failed: ${describeError(err)}`);
      // Only a schema failure is worth re-spending tokens on. Provider errors
      // were already retried inside OpenRouter via `models`.
      if (!NoObjectGeneratedError.isInstance(err)) break;
      args.onAttemptFailed?.(candidates[0]);
      restartReason = `${candidates[0]} returned unusable output; retrying with ${route.models[start + 1] ?? "nothing"}`;
    }
  }

  if (lastError) console.error("[solve] all solver attempts failed", lastError);
  return null;
}

/* -------------------------------------------------------------------------- */
/* Agent 4 — checker                                                          */
/* -------------------------------------------------------------------------- */

const checkMaxOutput = () => cfgInt("DSOLVE_CHECK_MAX_OUTPUT");
/** Below this the checker's disagreement is not trusted enough to act on. */
export const checkMinConfidence = () => cfgRatio("DSOLVE_CHECK_MIN_CONFIDENCE");

export function checkReserveUsd(): number {
  const input = estimateTokens(CHECKER_SYSTEM) + schemaTokens(CheckSchema) + 1_000;
  return worstCaseCost([checkerModel()], input, checkMaxOutput());
}

async function crossCheck(args: {
  classification: Classification;
  output: SolverOutput;
  budget: Budget;
  signal?: AbortSignal;
}): Promise<Check | null> {
  const { budget, signal } = args;
  const model = checkerModel();
  const reservation = budget.reserve(checkReserveUsd());
  if (!reservation) return null;
  const started = Date.now();

  try {
    const result = await generateText({
      model: openrouter().chat(model, {
        // Reasoning counts towards max_tokens, so keep it below the ceiling.
        reasoning: reasoningTokens(Math.min(cfgInt("DSOLVE_CHECK_REASONING"), Math.max(0, checkMaxOutput() - 500))),
        usage: { include: true },
      }),
      maxOutputTokens: checkMaxOutput(),
      output: Output.object({ schema: CheckSchema }),
      system: CHECKER_SYSTEM,
      abortSignal: signal,
      // Text only: the checker works from the transcript, which is why the
      // router only asks for a check when transcription confidence is high.
      prompt: checkerContext(args.classification, args.output),
    });
    budget.settle(
      reservation,
      callRecord({
        role: "checker",
        model: result.response?.modelId ?? model,
        started,
        usage: result.usage,
        providerMetadata: result.providerMetadata,
      }),
    );
    return result.output;
  } catch (err) {
    if (isAbort(err, signal)) {
      budget.settle(reservation, unknownCallRecord("checker", model, started, reservation.usd, "aborted"));
      throw err;
    }
    const usage = NoObjectGeneratedError.isInstance(err) ? err.usage : undefined;
    budget.settle(
      reservation,
      usage
        ? callRecord({ role: "checker", model, started, usage, failed: describeError(err) })
        : unknownCallRecord("checker", model, started, 0, describeError(err)),
    );
    console.warn(`[solve] cross-check failed: ${describeError(err)}`);
    return null;
  }
}

/* -------------------------------------------------------------------------- */
/* The whole solve                                                            */
/* -------------------------------------------------------------------------- */

export interface SolveResult {
  classification: Classification;
  route: Route;
  solution: Solution | null;
  meta: SolveMeta;
}

/** Joins the solver's steps with whatever the diagram agents drew. */
function assemble(output: SolverOutput, visuals: Map<number, Visual | null>): Solution {
  return {
    ...output,
    steps: output.steps.map((s, i) => ({ title: s.title, body: s.body, visual: visuals.get(i) ?? null })),
  };
}

/**
 * Runs every agent for one photo, reporting progress through `emit`.
 *
 * Resolves with the result in every handled case, including "no question" and
 * "solver failed" (both also emitted as events). Rejects only on abort or an
 * unexpected error, which the caller reports.
 */
export async function runSolve(args: {
  /** The photo. Null for a typed question. */
  image: ImageInput | null;
  /** A typed question, used when there is no photo. */
  text?: string;
  /** The student's note to intake and solver: "only Q3 and Q5", "explain in Hinglish". */
  instruction?: string;
  /**
   * A transcript the student corrected. Intake is skipped and this is solved
   * as given — the student has told us what the question says.
   */
  classificationOverride?: Classification;
  emit: (e: SolveEvent) => void;
  signal?: AbortSignal;
  budget?: Budget;
  /** Evaluation only: bypass the difficulty mapping (see `selectRoute`). */
  forceTier?: Route["tier"];
  /**
   * Runs once intake has counted the questions, before any solving money is
   * spent. The web route charges credits here; throwing stops the solve.
   */
  onClassified?: (c: Classification) => Promise<void>;
}): Promise<SolveResult> {
  const { image, emit, signal } = args;
  const instruction = (args.instruction ?? "").trim();
  const budget = args.budget ?? new Budget();
  const started = Date.now();
  if (!image && !args.text?.trim() && !args.classificationOverride) throw new Error("Nothing to solve.");

  /* ---- intake ---- */
  let classification: Classification;
  let intake: CallRecord;
  if (args.classificationOverride) {
    classification = normalizeClassification(args.classificationOverride);
    intake = { role: "intake", model: "student-edited transcript", ms: 0, cost: 0, estimated: false };
  } else {
    ({ classification, call: intake } = await classify(image ?? { text: args.text ?? "" }, signal, instruction));
    budget.record(intake);
  }
  const extras: PromptExtras = {
    instruction,
    // An edited transcript still has its photo attached, but the student's
    // text now outranks it: say so by treating it as typed.
    hasPhoto: !!image && !args.classificationOverride,
    maxQuestions: maxBilledQuestions(),
  };
  // N questions in one photo are N answers' worth of work: N times the cap.
  budget.forQuestions(classification.questionCount);
  const route = selectRoute(classification, args.forceTier ?? undefined);
  emit({ t: "classification", classification, tier: route.tier, reason: route.reason });
  if (route.tier !== null) await args.onClassified?.(classification);

  const meta = (over: Partial<SolveMeta>): SolveMeta => ({
    tier: route.tier,
    reason: route.reason,
    classifierModel: intake.model,
    solverModel: null,
    escalatedFrom: null,
    classifyMs: intake.ms,
    solveMs: 0,
    totalMs: Date.now() - started,
    costUsd: budget.spent,
    budgetUsd: budget.cap,
    calls: budget.calls,
    check: null,
    ...over,
  });

  if (route.tier === null) {
    emit({
      t: "no-question",
      message:
        "I couldn't find a question in that image. Make sure the whole question is in frame and in focus, then try again.",
    });
    const m = meta({});
    emit({ t: "done", meta: m });
    return { classification, route, solution: null, meta: m };
  }

  /* ---- solver (+ diagrams as steps land) ---- */
  const solveStarted = Date.now();
  let escalatedFrom: string | null = null;
  let finalRoute = route;

  let attempt: Attempt | null;
  try {
    attempt = await runSolver({
      image,
      extras,
      classification,
      route,
      budget,
      emit,
      signal,
      holdBackUsd: route.crossCheck ? checkReserveUsd() : 0,
      onAttemptFailed: (m) => (escalatedFrom = m),
    });
  } catch (err) {
    if (!(err instanceof BudgetExceededError)) throw err;
    emit({ t: "error", message: "This question needs more than the configured spending limit allows.", retryable: false });
    const m = meta({ solveMs: Date.now() - solveStarted });
    emit({ t: "done", meta: m });
    return { classification, route, solution: null, meta: m };
  }

  if (!attempt) {
    emit({
      t: "error",
      message:
        "The solver couldn't produce a usable solution for this question. Retaking the photo with the question filling more of the frame usually helps.",
      retryable: true,
    });
    const m = meta({ solveMs: Date.now() - solveStarted, escalatedFrom });
    emit({ t: "done", meta: m });
    return { classification, route, solution: null, meta: m };
  }

  /* ---- cross-check, running alongside the diagrams ---- */
  let check: CheckResult | null = null;
  if (route.crossCheck) {
    const verdict = await crossCheck({ classification, output: attempt.output, budget, signal });

    if (!verdict) {
      check = { status: "skipped", note: "The cross-check could not run." };
    } else if (verdict.agrees) {
      check = { status: "agreed", note: "A second model reached the same answer independently." };
    } else if (verdict.confidence < checkMinConfidence()) {
      check = {
        status: "skipped",
        note: `A second model was unsure (confidence ${verdict.confidence.toFixed(2)}), so its different answer was not acted on.`,
      };
    } else {
      const esc = escalationRoute(route);
      // Decide affordability before discarding anything: the first attempt's
      // in-flight diagrams count as available, since aborting returns them.
      const affordable =
        planFor(classification, esc, budget.remaining + attempt.diagrams.outstandingUsd, 0, extras) !== null;
      if (affordable) await attempt.diagrams.abort();
      const replaced = attempt.model;
      const retry = !affordable
        ? null
        : await runSolver({
        image,
        extras,
        classification,
        route: esc,
        budget,
        emit,
        signal,
        holdBackUsd: 0,
        restartReason: "A cross-check disagreed with the first answer; re-solving with a stronger model.",
      });

      if (retry) {
        escalatedFrom = replaced;
        finalRoute = esc;
        attempt = retry;
        check = {
          status: "resolved",
          note: `A second model disagreed (${verdict.discrepancy || `it got ${verdict.independentAnswer}`}), so a stronger model re-solved it.`,
        };
      } else {
        check = {
          status: "disagreed",
          note: `A second model got ${verdict.independentAnswer}${verdict.discrepancy ? ` — ${verdict.discrepancy}` : ""}. There was no budget left to re-solve, so check this answer.`,
        };
        if (affordable) {
          // The re-solve was planned but then failed, and the first attempt's
          // diagrams were already discarded for it. The first answer stands
          // without them; tell the client they are gone.
          const firstOutput = attempt.output;
          attempt = { ...attempt, diagrams: new DiagramRunner({ image, classification, budget, emit, max: 0 }) };
          emit({ t: "restart", reason: "The re-solve failed; showing the first answer." });
          emit({ t: "partial", solution: firstOutput as PartialSolution });
          firstOutput.steps.forEach((_, i) => emit({ t: "visual-failed", step: i }));
        }
      }
    }
    emit({ t: "check", check });
  }

  const visuals = await attempt.diagrams.results();
  const solution = assemble(attempt.output, visuals);
  emit({ t: "solution", solution });

  const m = meta({
    tier: finalRoute.tier,
    reason: finalRoute.reason,
    solverModel: attempt.model,
    escalatedFrom,
    solveMs: Date.now() - solveStarted,
    totalMs: Date.now() - started,
    costUsd: budget.spent,
    check,
  });
  emit({ t: "done", meta: m });
  return { classification, route: finalRoute, solution, meta: m };
}

export { selectRoute, NoObjectGeneratedError };
