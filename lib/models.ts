/**
 * Model prices, and the token arithmetic the budget planner runs on.
 *
 * Prices are USD per million tokens (input / output), read from OpenRouter's
 * live catalogue on the date below, and editable in the admin panel (Settings
 * → Model catalogue). They are used *before* a call, to decide
 * how many output tokens a solve can afford. What we actually spent comes back
 * from OpenRouter's usage accounting afterwards and is what gets reported —
 * this table only has to be close enough to plan with.
 *
 * `npm run check:models` compares the built-in table with the live catalogue and fails
 * on drift, so a price rise turns into a loud local failure rather than a
 * quiet budget overrun.
 */

import { cfg } from "./config";

export interface Price {
  /** USD per million input tokens. */
  in: number;
  /** USD per million output tokens (reasoning tokens are billed as output). */
  out: number;
}

/** One row of the model catalogue. */
export interface ModelEntry extends Price {
  /**
   * The model has been observed to ignore `max_tokens`, which the budget
   * relies on. No plan can bound such a model, so the planner refuses to
   * route to it.
   */
  ignoresCap?: boolean;
  /** Free text for the admin panel ("vision", "measured 2026-11-24", …). */
  note?: string;
}

export type Catalog = Record<string, ModelEntry>;

export const PRICES_CHECKED_ON = "2026-11-24";

/**
 * The built-in catalogue. An admin can replace it wholesale from the panel
 * (setting `DSOLVE_MODEL_CATALOG`, stored as JSON); this is what "reset"
 * returns to.
 */
export const BUILTIN_CATALOG: Catalog = {
  "google/gemini-3.1-flash-lite": { in: 0.25, out: 1.5 },
  "google/gemini-3.8-flash": { in: 0.83, out: 4.13 },
  "qwen/qwen3.8-flash": { in: 0.15, out: 0.47 },
  // Measured 2026-11-24: sent max_tokens ≈ 5,400 with a reasoning cap, it
  // returned 10,795 output tokens and cost $0.074 on one answer — over the
  // whole $0.05 ceiling. Clear the flag only after re-measuring it.
  "x-ai/grok-4.7": { in: 2.0, out: 6.0, ignoresCap: true, note: "ignores max_tokens (measured 2026-11-24)" },
  "openai/gpt-6-luna": { in: 0.1, out: 0.5 },
  "z-ai/glm-5.3-flash": { in: 0.12, out: 0.38 },
  "z-ai/glm-5.3-flashx": { in: 0.37, out: 1.25 },
  // Not routed to by default — too expensive for the per-answer budget — but
  // kept so an override to one of them is planned at its real price.
  "google/gemini-4-argon": { in: 2.0, out: 10.0 },
  "openai/gpt-6.2-sol": { in: 2.0, out: 10.0 },
  "anthropic/claude-opus-5": { in: 5.0, out: 25.0 },
};

const MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i;

/**
 * Parses and checks a catalogue as stored. Prices must be finite and
 * non-negative, and the table must not be empty: every role needs a model.
 */
export function parseCatalog(raw: string): { ok: true; catalog: Catalog } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Not valid JSON." };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { ok: false, error: "Expected an object of model ids." };
  const out: Catalog = {};
  for (const [id, v] of Object.entries(data as Record<string, unknown>)) {
    if (!MODEL_ID.test(id) || id.length > 100) return { ok: false, error: `"${id}" is not an OpenRouter model id (vendor/model).` };
    const e = v as Partial<ModelEntry> | null;
    const price = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1000;
    if (!e || !price(e.in) || !price(e.out)) return { ok: false, error: `${id}: prices must be numbers from 0 to 1000 (USD per million tokens).` };
    out[id] = {
      in: e.in!,
      out: e.out!,
      ...(e.ignoresCap ? { ignoresCap: true } : {}),
      ...(typeof e.note === "string" && e.note.trim() ? { note: e.note.trim().slice(0, 200) } : {}),
    };
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "The catalogue needs at least one model." };
  if (Object.keys(out).length > 200) return { ok: false, error: "At most 200 models." };
  return { ok: true, catalog: out };
}

let parsed: { raw: string; catalog: Catalog } | null = null;

/** The catalogue in force: the admin's (or env's) table, else the built-in one. */
export function catalog(): Catalog {
  const raw = cfg("DSOLVE_MODEL_CATALOG", "");
  if (!raw) return BUILTIN_CATALOG;
  if (parsed?.raw === raw) return parsed.catalog;
  const r = parseCatalog(raw);
  if (!r.ok) {
    console.warn(`[dsolve] ignoring DSOLVE_MODEL_CATALOG (${r.error}); using the built-in table.`);
    parsed = { raw, catalog: BUILTIN_CATALOG };
  } else parsed = { raw, catalog: r.catalog };
  return parsed.catalog;
}

/** Model ids in the catalogue in force. */
export const knownModels = (): ReadonlySet<string> => new Set(Object.keys(catalog()));

export const honorsOutputCap = (model: string) => !catalog()[model]?.ignoresCap;

/**
 * Used for a model missing from the catalogue (typically an env override
 * nobody priced). Deliberately pessimistic: the planner then grants fewer
 * tokens rather than overspending.
 */
export const UNKNOWN_PRICE: Price = { in: 5.0, out: 25.0 };

const warned = new Set<string>();

export function priceOf(model: string): Price {
  const p = catalog()[model];
  if (p) return p;
  if (!warned.has(model)) {
    warned.add(model);
    console.warn(
      `[dsolve] no price on record for "${model}"; planning at $${UNKNOWN_PRICE.in}/$${UNKNOWN_PRICE.out} per Mtok. Add it to the model catalogue in the admin panel.`,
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
