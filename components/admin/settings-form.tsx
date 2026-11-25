"use client";

import { useMemo, useState, type ReactNode } from "react";
import { AdminFetchError, Badge, adminFetch, btnCls, btnDangerCls, btnGhostCls, inputCls, useAdmin } from "@/components/admin/kit";

/**
 * Shared state and controls for the two pages that edit `/api/admin/settings`:
 * Settings (credits, limits) and Models (LLM routing, model catalogue). Both
 * load the same payload; each page shows its own slice and saves edits in one
 * all-or-nothing batch.
 */

export type Kind = "model" | "models" | "effort" | "usd" | "int" | "ratio" | "bool";
export type Source = "admin" | "env" | "default";

export interface SettingView {
  key: string;
  label: string;
  group: string;
  kind: Kind;
  help: string;
  default: string;
  value: string;
  source: Source;
}

export interface ModelEntry {
  in: number;
  out: number;
  ignoresCap?: boolean;
  note?: string;
}

export interface CatalogRow extends ModelEntry {
  id: string;
  usedBy: string[];
}

export interface Payload {
  settings: SettingView[];
  catalog: { models: CatalogRow[]; source: Source; builtin: Record<string, ModelEntry> };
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

export const CATALOG_KEY = "DSOLVE_MODEL_CATALOG";
export const EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh"];

export const parseList = (v: string) =>
  v.trim().toLowerCase() === "none" ? [] : v.split(",").map((s) => s.trim()).filter(Boolean);
export const money = (n: number | null | undefined) => (n == null ? "—" : `$${n}`);

export function useSettingsForm() {
  const { data, error, reload, setData } = useAdmin<Payload>("/api/admin/settings");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  /** The catalogue as it will be after saving: the draft if edited, else the server's. */
  const catalog: Record<string, ModelEntry> = useMemo(() => {
    if (CATALOG_KEY in edits) {
      if (edits[CATALOG_KEY] === "") return data?.catalog.builtin ?? {};
      try {
        return JSON.parse(edits[CATALOG_KEY]) as Record<string, ModelEntry>;
      } catch {
        return {};
      }
    }
    return Object.fromEntries(
      (data?.catalog.models ?? []).map((r) => [r.id, { in: r.in, out: r.out, ignoresCap: r.ignoresCap, note: r.note }]),
    );
  }, [edits, data]);

  const byGroup = useMemo(() => {
    const m = new Map<string, SettingView[]>();
    for (const s of data?.settings ?? []) m.set(s.group, [...(m.get(s.group) ?? []), s]);
    return m;
  }, [data]);

  const save = async (batch: Record<string, string>) => {
    setSaving(true);
    setErrors({});
    setSaveError(null);
    try {
      const r = await adminFetch<Payload>("/api/admin/settings", { method: "PUT", body: JSON.stringify({ edits: batch }) });
      setData(r);
      setEdits((x) => Object.fromEntries(Object.entries(x).filter(([k]) => !(k in batch))));
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      return true;
    } catch (e) {
      if (e instanceof AdminFetchError && e.body?.errors) setErrors(e.body.errors as Record<string, string>);
      setSaveError(e instanceof Error ? e.message : "Couldn't save.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const edit = (key: string, value: string) => setEdits((x) => ({ ...x, [key]: value }));
  const discard = () => {
    setEdits({});
    setErrors({});
    setSaveError(null);
  };

  /** Props for one setting's `<Field>`. */
  const fieldProps = (s: SettingView) => ({
    s,
    value: edits[s.key] ?? s.value,
    changed: s.key in edits,
    error: errors[s.key],
    catalog,
    onChange: (v: string) => edit(s.key, v),
    onReset: () => void save({ [s.key]: "" }),
  });

  return { data, error, reload, edits, errors, saving, saved, saveError, catalog, byGroup, save, edit, discard, fieldProps };
}

export type SettingsForm = ReturnType<typeof useSettingsForm>;

/* --------------------------------------------------------------- source */

export function SourceBadge({ changed, source }: { changed: boolean; source: Source }) {
  if (changed) return <Badge tone="work">unsaved</Badge>;
  if (source === "admin") return <Badge tone="work">set here</Badge>;
  if (source === "env") return <Badge>from env</Badge>;
  return null;
}

/* ---------------------------------------------------------------- field */

const fieldInput = `${inputCls} py-2`;

export function Field({
  s,
  value,
  changed,
  error,
  catalog,
  onChange,
  onReset,
  label,
}: {
  s: SettingView;
  value: string;
  changed: boolean;
  error?: string;
  catalog: Record<string, ModelEntry>;
  onChange: (v: string) => void;
  onReset: () => void;
  /** Overrides `s.label`, e.g. to drop a prefix the surrounding card already shows. */
  label?: string;
}) {
  const ids = Object.keys(catalog);
  const p = s.kind === "model" ? catalog[value] : null;
  const err = error ? "border-mark" : "";

  const modelSelect = (v: string, set: (v: string) => void, id?: string) => (
    <select id={id} value={v} onChange={(e) => set(e.target.value)} className={`${fieldInput} w-full min-w-0 font-mono text-xs ${err}`}>
      {!catalog[v] ? <option value={v}>{v} (not in catalogue)</option> : null}
      {ids.map((m) => (
        <option key={m} value={m}>
          {m} — ${catalog[m].in} in / ${catalog[m].out} out
          {catalog[m].ignoresCap ? " · ignores max_tokens" : ""}
        </option>
      ))}
    </select>
  );

  let control: ReactNode;
  if (s.kind === "model") {
    control = modelSelect(value, onChange, s.key);
  } else if (s.kind === "models") {
    const list = parseList(value);
    const write = (next: string[]) => onChange(next.length ? next.join(",") : "none");
    control = (
      <div className="flex flex-col gap-2">
        {list.map((m, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-4 shrink-0 text-right font-mono text-xs text-ink-2">{i + 1}</span>
            {modelSelect(m, (v) => write(list.map((x, j) => (j === i ? v : x))), i === 0 ? s.key : undefined)}
            <button
              type="button"
              className={`${btnDangerCls} py-2`}
              aria-label={`Remove fallback ${i + 1}`}
              onClick={() => write(list.filter((_, j) => j !== i))}
            >
              ×
            </button>
          </div>
        ))}
        {list.length === 0 ? <p className="font-sans text-xs italic text-ink-2">No fallback: if the model errors, the call fails.</p> : null}
        {list.length < 4 && ids.length ? (
          <button
            type="button"
            className={`${btnGhostCls} self-start`}
            onClick={() => write([...list, ids.find((m) => !list.includes(m)) ?? ids[0]])}
          >
            + Add fallback
          </button>
        ) : null}
      </div>
    );
  } else if (s.kind === "effort") {
    control = (
      <select id={s.key} value={value} onChange={(e) => onChange(e.target.value)} className={`${fieldInput} w-44 ${err}`}>
        {EFFORTS.map((e) => (
          <option key={e} value={e}>
            {e}
          </option>
        ))}
      </select>
    );
  } else {
    const unit =
      s.group === "Credits" ? "credits" : s.kind === "int" && /REASONING|OUTPUT/.test(s.key) ? "tokens" : s.kind === "int" && /DIAGRAMS/.test(s.key) ? "diagrams" : null;
    control = (
      <div className="flex items-center gap-2">
        {s.kind === "usd" ? <span className="font-mono text-sm text-ink-2">$</span> : null}
        <input
          id={s.key}
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${fieldInput} w-36 font-mono ${err}`}
        />
        {unit ? <span className="font-sans text-xs text-ink-2">{unit}</span> : null}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={s.key} className="font-sans text-sm font-medium text-ink">
          {label ?? s.label}
        </label>
        <span className="flex items-center gap-1.5">
          <SourceBadge changed={changed} source={s.source} />
          {s.source === "admin" && !changed ? (
            <button type="button" className="font-sans text-xs text-ink-2 hover:text-mark" title={`Back to ${s.default}`} onClick={onReset}>
              reset
            </button>
          ) : null}
        </span>
      </div>
      {control}
      <p className="font-sans text-xs leading-relaxed text-ink-2">
        {error ? <span className="text-mark">{error} </span> : null}
        {s.help}
        {p ? ` $${p.in} in / $${p.out} out per million tokens.` : ""}
        {p?.ignoresCap ? <span className="text-mark"> Ignores max_tokens: the planner will refuse it.</span> : null}
        {!changed && s.source !== "default" ? <span className="opacity-70"> Default {s.default}.</span> : null}
      </p>
    </div>
  );
}

/* -------------------------------------------------------------- save bar */

export function SaveBar({ form, scope }: { form: SettingsForm; scope?: (key: string) => boolean }) {
  const { edits, saving, saved, saveError, save, discard } = form;
  const mine = Object.fromEntries(Object.entries(edits).filter(([k]) => !scope || scope(k)));
  const n = Object.keys(mine).length;
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-t border-rule bg-paper/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
      <button type="button" className={btnCls} disabled={!n || saving} onClick={() => void save(mine)}>
        {saving ? "Saving…" : n ? `Save ${n} change${n === 1 ? "" : "s"}` : "Saved"}
      </button>
      {n ? (
        <button type="button" className={btnGhostCls} onClick={discard}>
          Discard
        </button>
      ) : null}
      {saved ? <span className="rise font-sans text-sm text-work">Saved. New requests use it now.</span> : null}
      {saveError ? <span className="font-sans text-sm text-mark">{saveError}</span> : null}
    </div>
  );
}
