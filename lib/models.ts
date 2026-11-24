/**
 * Model prices, and the token arithmetic the budget planner runs on.
 *
 * Prices are USD per million tokens (input / output), read from OpenRouter's
 * live catalogue on the date below. They are used *before* a call, to decide
 * how many output tokens a solve can afford. What we actually spent comes back
 * from OpenRouter's usage accounting afterwards and is what gets reported —
 * this table only has to be close enough to plan with.
 *
 * `npm run check:models` compares this table with the live catalogue and fails
 * on drift, so a price rise turns into a loud local failure rather than a
 * quiet budget overrun.
 */

export interface Price {
  /** USD per million input tokens. */
  in: number;
  /** USD per million output tokens (reasoning tokens are billed as output). */
  out: number;
}

export const PRICES_CHECKED_ON = "2026-11-24";

export const PRICES: Record<string, Price> = {
  "google/gemini-3.1-flash-lite": { in: 0.25, out: 1.5 },
  "google/gemini-3.8-flash": { in: 0.83, out: 4.13 },
  "qwen/qwen3.8-flash": { in: 0.15, out: 0.47 },
  "x-ai/grok-4.7": { in: 2.0, out: 6.0 },
  "openai/gpt-6-luna": { in: 0.1, out: 0.5 },
  "z-ai/glm-5.3-flash": { in: 0.12, out: 0.38 },
  "z-ai/glm-5.3-flashx": { in: 0.37, out: 1.25 },
  // Not routed to by default — too expensive for the per-answer budget — but
  // kept so an env override to one of them is planned at its real price.
  "google/gemini-4-argon": { in: 2.0, out: 10.0 },
  "openai/gpt-6.2-sol": { in: 2.0, out: 10.0 },
  "anthropic/claude-opus-5": { in: 5.0, out: 25.0 },
};

/**
 * Models observed to ignore `max_tokens`, which the budget relies on.
 *
 * Measured 2026-11-24: x-ai/grok-4.7, sent max_tokens ≈ 5,400 with a reasoning
 * cap, returned 10,795 output tokens and cost $0.074 on one answer — over the
 * whole $0.05 ceiling. No plan can bound such a model, so the planner refuses
 * to route to it. Remove an id only after re-measuring it.
 */
export const IGNORES_OUTPUT_CAP = new Set<string>(["x-ai/grok-4.7"]);

export const honorsOutputCap = (model: string) => !IGNORES_OUTPUT_CAP.has(model);

/**
 * Used for a model missing from the table (typically an env override nobody
 * priced). Deliberately pessimistic: the planner then grants fewer tokens
 * rather than overspending.
 */
export const UNKNOWN_PRICE: Price = { in: 5.0, out: 25.0 };

const warned = new Set<string>();

export function priceOf(model: string): Price {
  const p = PRICES[model];
  if (p) return p;
  if (!warned.has(model)) {
    warned.add(model);
    console.warn(
      `[dsolve] no price on record for "${model}"; planning at $${UNKNOWN_PRICE.in}/$${UNKNOWN_PRICE.out} per Mtok. Add it to lib/models.ts.`,
    );
  }
  return UNKNOWN_PRICE;
}

export const costOf = (model: string, inputTokens: number, outputTokens: number): number => {
  const p = priceOf(model);
  return (inputTokens * p.in + outputTokens * p.out) / 1e6;
};

/**
 * The worst-case cost across a fallback chain.
 *
 * OpenRouter may serve any model in `models`, and every candidate receives the
 * same `max_tokens`, so the plan must be affordable on the most expensive one.
 */
export const worstCaseCost = (models: string[], inputTokens: number, outputTokens: number) =>
  Math.max(...models.map((m) => costOf(m, inputTokens, outputTokens)));

/**
 * The largest output allowance that keeps every candidate within `usd`.
 * Zero when even the input cannot be afforded.
 */
export function affordableOutputTokens(models: string[], inputTokens: number, usd: number): number {
  let best = Infinity;
  for (const m of models) {
    const p = priceOf(m);
    const left = usd - (inputTokens * p.in) / 1e6;
    best = Math.min(best, left <= 0 ? 0 : (left * 1e6) / p.out);
  }
  return Number.isFinite(best) ? Math.floor(best) : 0;
}

/**
 * Input tokens an image costs, for planning only. Providers tokenise images
 * differently (Gemini tiles, Qwen patches); a 1600px phone photo lands around
 * 1,000–1,500 on all the models we route to. Taking the high end means a plan
 * errs towards underspending.
 */
export const IMAGE_TOKENS = 1500;

/**
 * Rough token count for prompt text. ~3.5 characters per token is close for
 * English prose; LaTeX and JSON run denser, which again errs towards
 * underspending.
 */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3.5);
