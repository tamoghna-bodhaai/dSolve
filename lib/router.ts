import { affordableOutputTokens, honorsOutputCap, IMAGE_TOKENS, worstCaseCost } from "./models";
import { cfg } from "./config";
import type { Classification } from "./schemas";

/**
 * Model routing under a per-answer budget.
 *
 * Pass 1 classifies the photo cheaply; this module turns that classification
 * into a solver tier, and turns a tier plus the budget left into concrete
 * token limits. Every tier currently runs gemini-3.8-flash; tiers differ in
 * how much reasoning they may buy and whether a cheap checker re-derives the
 * answer. A confident disagreement re-solves with more reasoning (see
 * `lib/pipeline.ts`). Hard questions skip the check, because no budget would
 * be left to act on it.
 *
 * Every model id is overridable by env var, and `scripts/check-models.ts`
 * verifies them upstream. Prices live in `lib/models.ts`.
 */

export type Tier = "fast" | "standard" | "hard";

export interface TierConfig {
  /** First choice. */
  primary: string;
  /** Tried by OpenRouter in order if `primary` errors or is rate-limited. */
  fallbacks: string[];
  /** Ceiling on reasoning tokens; the budget may grant fewer. */
  reasoningTokens: number;
  /** Most this tier may spend on the solver call, leaving room to escalate. */
  targetUsd: number;
}

/** Admin override, then env, then the default (see `lib/config.ts`). */
const env = (key: string, fallback: string) => cfg(key, fallback);

/** Vision model for pass 1. Cheap, and only ever asked to transcribe and tag. */
export const classifierModel = () => env("DSOLVE_MODEL_CLASSIFIER", "google/gemini-3.1-flash-lite");

/**
 * Re-derives the answer from the transcript to catch a wrong cheap solve.
 * A different model family from the cheap solver, so the two are less likely
 * to make the same mistake.
 */
export const checkerModel = () => env("DSOLVE_MODEL_CHECKER", "google/gemini-3.1-flash-lite");

/** Draws one diagram from a brief. Fills a small schema; needs no deep reasoning. */
export const diagramModels = () => [
  env("DSOLVE_MODEL_DIAGRAM", "google/gemini-3.1-flash-lite"),
  env("DSOLVE_MODEL_DIAGRAM_FALLBACK", "z-ai/glm-5.3-flashx"),
];

export const tiers = (): Record<Tier, TierConfig> => ({
  // gemini-3.8-flash across every tier: it handles JEE Advanced, and is ~3x
  // faster than qwen3.8-flash at ~$0.011 an answer. The fallback is
  // glm-5.3-flashx: as fast, filled every schema field correctly in testing
  // (glm-5.3-flash did not), and cheaper than gemini, which matters because
  // every candidate is planned at the chain's most expensive price.
  fast: {
    primary: env("DSOLVE_MODEL_FAST", "google/gemini-3.8-flash"),
    fallbacks: [env("DSOLVE_MODEL_FAST_FALLBACK", "z-ai/glm-5.3-flashx")],
    reasoningTokens: 2_000,
    // Worst-case ceiling for the reservation; actual spend settles lower.
    targetUsd: 0.02,
  },
  standard: {
    primary: env("DSOLVE_MODEL_STANDARD", "google/gemini-3.8-flash"),
    fallbacks: [env("DSOLVE_MODEL_STANDARD_FALLBACK", "z-ai/glm-5.3-flashx")],
    reasoningTokens: 8_000,
    targetUsd: 0.03,
  },
  // Not cross-checked: after a strong solve there is no budget left to act on
  // a disagreement, and a weak checker would mostly raise false alarms.
  // Not grok-4.7, despite its strength: it ignores max_tokens (see
  // IGNORES_OUTPUT_CAP in lib/models.ts), so no budget can bound it.
  hard: {
    primary: env("DSOLVE_MODEL_HARD", "google/gemini-3.8-flash"),
    fallbacks: [env("DSOLVE_MODEL_HARD_FALLBACK", "z-ai/glm-5.3-flashx")],
    reasoningTokens: 12_000,
    targetUsd: 1, // effectively "whatever is left"
  },
});

/**
 * Re-solves an answer the cross-check rejected, with whatever budget is left.
 * Currently the same model as the cheap tiers, so this buys more reasoning,
 * not a different model; point DSOLVE_MODEL_ESCALATE elsewhere to change that.
 */
export const escalationConfig = (): TierConfig => ({
  primary: env("DSOLVE_MODEL_ESCALATE", "google/gemini-3.8-flash"),
  // Cheaper than the primary on purpose: every candidate gets the same
  // max_tokens, so a pricier fallback would shrink the primary's allowance.
  fallbacks: [env("DSOLVE_MODEL_ESCALATE_FALLBACK", "z-ai/glm-5.3-flashx")],
  reasoningTokens: 10_000,
  targetUsd: 1,
});

const ORDER: Tier[] = ["fast", "standard", "hard"];

const bumpTier = (t: Tier): Tier => ORDER[Math.min(ORDER.indexOf(t) + 1, ORDER.length - 1)];

export interface Route {
  /** Null means: do not run pass 2 at all. */
  tier: Tier | null;
  /** Ordered candidates — `[0]` is primary, the rest are OpenRouter fallbacks. */
  models: string[];
  reasoningTokens: number;
  targetUsd: number;
  /** Whether an independent model re-derives the answer afterwards. */
  crossCheck: boolean;
  /** Human-readable trace, surfaced in the `done` event and in the CLI. */
  reason: string;
}

/** Question types with one checkable answer. */
const CHECKABLE = new Set<Classification["questionType"]>(["mcq", "numerical"]);

/**
 * Picks the solver tier for a classified question.
 *
 * A photo we read *poorly* is bumped *up* a tier, not down: a marginal image is
 * precisely when the stronger model earns its cost.
 *
 * `forceTier` is for evaluation only (`npm run solve -- x.jpg --tier hard`): it
 * overrides the difficulty mapping so each tier can be tried on any fixture.
 */
export function selectRoute(c: Classification, forceTier?: Tier): Route {
  const table = tiers();

  if (c.subject === "other") {
    return {
      tier: null,
      models: [],
      reasoningTokens: 0,
      targetUsd: 0,
      crossCheck: false,
      reason: "no academic question detected in the image",
    };
  }

  let tier: Tier;
  const why: string[] = [];

  if (c.difficulty >= 4 || c.level === "jee-advanced") {
    tier = "hard";
    why.push(c.level === "jee-advanced" ? "JEE Advanced level" : `difficulty ${c.difficulty}`);
  } else if (c.difficulty === 3 || c.questionType === "proof" || c.questionType === "derivation") {
    // Long-form reasoning is where a low reasoning allowance fails most
    // visibly: the model skips the justification and asserts the result.
    tier = "standard";
    why.push(c.difficulty === 3 ? "difficulty 3" : `${c.questionType} needs room to reason`);
  } else {
    // Level alone no longer forces a tier: an easy JEE Main question is still
    // easy, and the cross-check catches the ones that are not.
    tier = "fast";
    why.push(`difficulty ${c.difficulty}, ${c.level} level`);
  }

  if (c.confidence < 0.6) {
    const from = tier;
    tier = bumpTier(tier);
    if (tier !== from) why.push(`bumped (transcription confidence ${c.confidence.toFixed(2)})`);
  } else if (c.imageIssues.length > 0 && c.confidence < 0.85) {
    // Minor issues on a confidently read photo are common and harmless; only
    // bump when they actually dented the reading.
    const from = tier;
    tier = bumpTier(tier);
    if (tier !== from) why.push(`bumped (image issues: ${c.imageIssues.join("; ")})`);
  }

  if (forceTier && forceTier !== tier) {
    why.push(`forced to ${forceTier} (was ${tier})`);
    tier = forceTier;
  }

  const cfg = table[tier];
  // The checker works from the transcript alone, so it is only meaningful
  // when the transcript can be trusted.
  const crossCheck = tier !== "hard" && CHECKABLE.has(c.questionType) && c.confidence >= 0.6;

  return {
    tier,
    models: [cfg.primary, ...cfg.fallbacks],
    reasoningTokens: cfg.reasoningTokens,
    targetUsd: cfg.targetUsd,
    crossCheck,
    reason: why.join("; "),
  };
}

/** The route used to re-solve after a failed cross-check. */
export function escalationRoute(from: Route): Route {
  const cfg = escalationConfig();
  return {
    tier: "hard",
    models: [...new Set([cfg.primary, ...cfg.fallbacks])],
    reasoningTokens: cfg.reasoningTokens,
    targetUsd: cfg.targetUsd,
    crossCheck: false,
    reason: `${from.reason}; escalated after failed cross-check`,
  };
}

/* -------------------------------------------------------------------------- */
/* Token planning                                                             */
/* -------------------------------------------------------------------------- */

/** Output tokens held back for the solution JSON itself, after reasoning. */
// Measured: a whole solution, reasoning included, ran 1,500–4,000 output tokens.
// Each further question in the photo adds its own share.
export const jsonReserve = (questionCount: number) => 2_000 + 1_500 * (Math.max(1, questionCount) - 1);

/** Below this much reasoning a solve is not worth starting. */
export const MIN_REASONING_TOKENS = 1_000;

export interface SolvePlan {
  models: string[];
  maxOutputTokens: number;
  reasoningTokens: number;
  /** Worst-case USD across the candidates; what gets reserved. */
  worstCaseUsd: number;
}

/**
 * Fits a route into `allowanceUsd`.
 *
 * Returns null when the allowance cannot buy the JSON plus a minimal amount of
 * reasoning on every candidate — the caller then reports the budget, rather
 * than starting a call that would truncate mid-answer.
 */
export function planSolve(args: {
  route: Route;
  promptTokens: number;
  allowanceUsd: number;
  /**
   * Questions in the photo. A photo of N questions is N solves' worth of
   * work, so the tier's reasoning ceiling and dollar target scale by N too;
   * the caller scales the budget itself (`Budget.forQuestions`).
   */
  questionCount: number;
}): SolvePlan | null {
  const { promptTokens } = args;
  const n = Math.max(1, Math.round(args.questionCount));
  // A model that ignores max_tokens cannot be planned for at any allowance.
  const models = args.route.models.filter(honorsOutputCap);
  const dropped = args.route.models.filter((m) => !honorsOutputCap(m));
  if (dropped.length > 0) warnUncapped(dropped);
  if (models.length === 0) return null;
  const route = {
    ...args.route,
    models,
    reasoningTokens: args.route.reasoningTokens * n,
    targetUsd: args.route.targetUsd * n,
  };
  const inputTokens = promptTokens + IMAGE_TOKENS;
  const reserve = jsonReserve(n);

  const fit = (allowance: number) => {
    const affordable = affordableOutputTokens(route.models, inputTokens, allowance);
    const maxOutputTokens = Math.min(route.reasoningTokens + reserve, affordable);
    return { maxOutputTokens, reasoningTokens: maxOutputTokens - reserve };
  };

  // The tier's target is a preference that keeps room to escalate, not a
  // reason to fail: when it is too tight for a minimal solve (several
  // questions in one photo need a bigger JSON reserve), spend from the real
  // allowance instead. Only the per-answer budget itself can refuse a solve.
  let plan = fit(Math.min(args.allowanceUsd, route.targetUsd));
  if (plan.reasoningTokens < MIN_REASONING_TOKENS) {
    plan = fit(args.allowanceUsd);
    plan = { ...plan, maxOutputTokens: Math.min(plan.maxOutputTokens, reserve + MIN_REASONING_TOKENS) };
    plan.reasoningTokens = plan.maxOutputTokens - reserve;
  }
  if (plan.reasoningTokens < MIN_REASONING_TOKENS) return null;
  const { maxOutputTokens, reasoningTokens } = plan;

  return {
    models: route.models,
    maxOutputTokens,
    reasoningTokens,
    worstCaseUsd: worstCaseCost(route.models, inputTokens, maxOutputTokens),
  };
}

const warnedUncapped = new Set<string>();
function warnUncapped(models: string[]) {
  for (const m of models) {
    if (warnedUncapped.has(m)) continue;
    warnedUncapped.add(m);
    console.warn(`[dsolve] not routing to ${m}: it ignores max_tokens, so the per-answer budget cannot bound it.`);
  }
}

/**
 * Answers a student's doubts about a finished solution: "explain this step",
 * free-form follow-ups. Text only, short outputs.
 */
export const tutorModels = () => [
  env("DSOLVE_MODEL_TUTOR", "google/gemini-3.8-flash"),
  env("DSOLVE_MODEL_TUTOR_FALLBACK", "z-ai/glm-5.3-flashx"),
];

/**
 * Writes fresh practice questions, each with its own worked solution and
 * answer key. Needs real reasoning: a wrong key is worse than no question.
 */
export const practiceModels = () => [
  env("DSOLVE_MODEL_PRACTICE", "google/gemini-3.8-flash"),
  env("DSOLVE_MODEL_PRACTICE_FALLBACK", "z-ai/glm-5.3-flashx"),
];

/**
 * Reads a photo of the student's own handwritten working (try-first mode) and
 * compares it with the saved reference solution. Vision, moderate reasoning.
 */
export const graderModels = () => [
  env("DSOLVE_MODEL_GRADER", "google/gemini-3.8-flash"),
  env("DSOLVE_MODEL_GRADER_FALLBACK", "z-ai/glm-5.3-flashx"),
];

/** dSolve Live: transcribes the student's page every few seconds, so it must be quick, cheap and good at handwriting. */
export const liveReaderModels = () => [env("DSOLVE_MODEL_LIVE_READER", "google/gemini-3.1-flash-lite")];

/** dSolve Live: judges the transcribed lines and writes the hints. Text only. */
export const liveModels = () => [env("DSOLVE_MODEL_LIVE", "openai/gpt-6-luna")];

/** Every model id the app can reach, for `scripts/check-models.ts`. */
export function allConfiguredModels(): string[] {
  const table = tiers();
  const esc = escalationConfig();
  const ids = [
    classifierModel(),
    checkerModel(),
    ...diagramModels(),
    ...tutorModels(),
    ...practiceModels(),
    ...graderModels(),
    ...liveReaderModels(),
    ...liveModels(),
    esc.primary,
    ...esc.fallbacks,
  ];
  for (const t of ORDER) ids.push(table[t].primary, ...table[t].fallbacks);
  return [...new Set(ids)];
}
