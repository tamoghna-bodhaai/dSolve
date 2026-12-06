import { PRICES } from "./models";
import { SETTING_BY_KEY, SETTINGS, resolve, setOverrides, validateSetting, type SettingSource } from "./config";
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

export const KNOWN_MODELS: ReadonlySet<string> = new Set(Object.keys(PRICES));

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

export async function listSettings(): Promise<SettingView[]> {
  await loadSettings(true);
  return SETTINGS.map((d) => ({ ...d, ...resolve(d.key) }));
}

/**
 * Applies a batch of admin edits. An empty string resets a key to env/default.
 * Validates everything first, so a batch is all-or-nothing.
 */
export async function saveSettings(
  edits: Record<string, string>,
  actor: string,
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  const set: [string, string][] = [];
  const reset: string[] = [];
  for (const [key, raw] of Object.entries(edits)) {
    if (!SETTING_BY_KEY.has(key)) {
      errors[key] = "Unknown setting.";
      continue;
    }
    if (raw.trim() === "") {
      reset.push(key);
      continue;
    }
    const v = validateSetting(key, raw, KNOWN_MODELS);
    if (v.ok) set.push([key, v.value]);
    else errors[key] = v.error;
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
