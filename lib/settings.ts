import { BUILTIN_CATALOG, catalog, parseCatalog, type Catalog } from "./models";
import {
  SETTING_BY_KEY,
  SETTINGS,
  parseModelList,
  resolve,
  setOverrides,
  validateSetting,
  type SettingSource,
} from "./config";
import { db } from "./db";

/**
 * Loads admin overrides from Postgres into the in-process snapshot that
 * `cfg()` reads. Called at the top of every request handler; cached for
 * `TTL_MS` so a busy server reads the table at most twice a minute. A save in
 * the admin panel busts the cache on the instance that took the save; other
 * instances catch up within the TTL.
 */

const TTL_MS = 30_000;
const g = globalThis as unknown as { __dsolveSettingsAt?: number };

export async function loadSettings(force = false): Promise<void> {
  const now = Date.now();
  if (!force && g.__dsolveSettingsAt && now - g.__dsolveSettingsAt < TTL_MS) return;
  const rows = await db()<{ key: string; value: string }[]>`SELECT key, value #>> '{}' AS value FROM settings`;
  setOverrides(Object.fromEntries(rows.filter((r) => SETTING_BY_KEY.has(r.key)).map((r) => [r.key, r.value])));
  g.__dsolveSettingsAt = now;
}

export const CATALOG_KEY = "DSOLVE_MODEL_CATALOG";

export interface SettingView {
  key: string;
  label: string;
  group: string;
  kind: string;
  help: string;
  default: string;
  value: string;
  source: SettingSource;
}

export interface CatalogView {
  models: (Catalog[string] & { id: string; usedBy: string[] })[];
  source: SettingSource;
  builtin: Catalog;
}

const MODEL_KINDS = new Set(["model", "models"]);

/** Model ids a setting value names. */
const idsOf = (kind: string, value: string) => (kind === "model" ? [value] : kind === "models" ? parseModelList(value) : []);

/** Which settings point at each model, for the catalogue view and for safe deletes. */
function usage(values: (key: string) => string): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const d of SETTINGS) {
    if (!MODEL_KINDS.has(d.kind)) continue;
    for (const id of idsOf(d.kind, values(d.key))) m.set(id, [...(m.get(id) ?? []), `${d.group.replace(/^LLM · /, "")} · ${d.label}`]);
  }
  return m;
}

export async function listSettings(): Promise<{ settings: SettingView[]; catalog: CatalogView }> {
  await loadSettings(true);
  const settings = SETTINGS.filter((d) => d.kind !== "catalog").map((d) => ({ ...d, ...resolve(d.key) }));
  const used = usage((k) => resolve(k).value);
  return {
    settings,
    catalog: {
      models: Object.entries(catalog()).map(([id, e]) => ({ id, ...e, usedBy: used.get(id) ?? [] })),
      source: resolve(CATALOG_KEY).source,
      builtin: BUILTIN_CATALOG,
    },
  };
}

/** The catalogue a value would produce, mirroring `catalog()` for "" (reset). */
function catalogFor(raw: string): Catalog | null {
  if (!raw.trim()) {
    const env = process.env[CATALOG_KEY]?.trim();
    if (!env) return BUILTIN_CATALOG;
    const r = parseCatalog(env);
    return r.ok ? r.catalog : BUILTIN_CATALOG;
  }
  const r = parseCatalog(raw);
  return r.ok ? r.catalog : null;
}

/**
 * Applies a batch of admin edits. An empty string resets a key to env/default.
 * Validates everything first, so a batch is all-or-nothing. Model settings are
 * checked against the catalogue *as it will be* after the batch, and a
 * catalogue edit may not drop a model some setting still routes to.
 */
export async function saveSettings(
  edits: Record<string, string>,
  actor: string,
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  const set: [string, string][] = [];
  const reset: string[] = [];

  let nextCatalog: Catalog = catalog();
  if (CATALOG_KEY in edits) {
    const raw = edits[CATALOG_KEY];
    const parsed = raw.trim() ? parseCatalog(raw) : null;
    if (parsed && !parsed.ok) errors[CATALOG_KEY] = parsed.error;
    else nextCatalog = catalogFor(raw) ?? nextCatalog;
  }
  const known: ReadonlySet<string> = new Set(Object.keys(nextCatalog));

  for (const [key, raw] of Object.entries(edits)) {
    const d = SETTING_BY_KEY.get(key);
    if (!d) {
      errors[key] = "Unknown setting.";
      continue;
    }
    if (raw.trim() === "") {
      reset.push(key);
      continue;
    }
    if (d.kind === "catalog") {
      if (!errors[key]) set.push([key, JSON.stringify(nextCatalog)]);
      continue;
    }
    const v = validateSetting(key, raw, known);
    if (v.ok) set.push([key, v.value]);
    else errors[key] = v.error;
  }

  // Every model setting, after the batch, must still name a catalogued model.
  if (!errors[CATALOG_KEY] && CATALOG_KEY in edits) {
    const after = (k: string) => {
      if (k in edits) {
        if (edits[k].trim()) return set.find(([sk]) => sk === k)?.[1] ?? edits[k];
        const e = process.env[k]?.trim();
        return e || (SETTING_BY_KEY.get(k)?.default ?? "");
      }
      return resolve(k).value;
    };
    const missing = [...usage(after).entries()].filter(([id]) => !known.has(id));
    if (missing.length) {
      errors[CATALOG_KEY] = `Still in use: ${missing.map(([id, by]) => `${id} (${by.join(", ")})`).join("; ")}. Point those settings elsewhere first.`;
    }
  }

  if (Object.keys(errors).length) return { ok: false, errors };

  await db().begin(async (tx) => {
    for (const [key, value] of set) {
      await tx`
        INSERT INTO settings (key, value, updated_by) VALUES (${key}, ${tx.json(value)}, ${actor})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`;
    }
    if (reset.length) await tx`DELETE FROM settings WHERE key IN ${tx(reset)}`;
  });
  await loadSettings(true);
  return { ok: true };
}
