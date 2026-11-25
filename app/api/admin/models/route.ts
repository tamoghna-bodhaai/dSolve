import { requireAdmin } from "@/lib/auth";
import { HttpError, handle, json } from "@/lib/http";
import { OPENROUTER_MODELS_URL } from "@/lib/openrouter";

/**
 * OpenRouter's live catalogue, trimmed to what the admin panel needs to add a
 * model or spot price drift: prices per million tokens and the capabilities
 * the pipeline depends on. Cached in-process for ten minutes.
 */

interface Upstream {
  id: string;
  name?: string;
  context_length?: number;
  architecture?: { input_modalities?: string[] };
  supported_parameters?: string[];
  pricing?: { prompt?: string; completion?: string };
}

export interface LiveModel {
  id: string;
  name: string;
  in: number | null;
  out: number | null;
  vision: boolean;
  structured: boolean;
  reasoning: boolean;
  context: number | null;
}

const TTL_MS = 10 * 60_000;
const g = globalThis as unknown as { __dsolveLiveModels?: { at: number; models: LiveModel[] } };

const perM = (v: string | undefined) => {
  const n = Number(v);
  return v != null && Number.isFinite(n) && n >= 0 ? Math.round(n * 1e6 * 1e4) / 1e4 : null;
};

export const GET = handle(async (req) => {
  await requireAdmin(req);
  const cached = g.__dsolveLiveModels;
  if (cached && Date.now() - cached.at < TTL_MS) return json({ models: cached.models, fetchedAt: cached.at });

  const res = await fetch(OPENROUTER_MODELS_URL, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!res?.ok) throw new HttpError(502, "Couldn't reach OpenRouter's model list. Try again shortly.");
  const data = ((await res.json()) as { data?: Upstream[] }).data ?? [];
  const models: LiveModel[] = data
    .map((m) => ({
      id: m.id,
      name: m.name ?? m.id,
      in: perM(m.pricing?.prompt),
      out: perM(m.pricing?.completion),
      vision: !!m.architecture?.input_modalities?.includes("image"),
      structured: !!m.supported_parameters?.includes("structured_outputs"),
      reasoning: !!m.supported_parameters?.includes("reasoning"),
      context: m.context_length ?? null,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
  g.__dsolveLiveModels = { at: Date.now(), models };
  return json({ models, fetchedAt: g.__dsolveLiveModels.at });
});
