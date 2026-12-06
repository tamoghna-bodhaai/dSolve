"use client";

import { useMemo, useState } from "react";
import { AdminFetchError, Badge, ErrorNote, PageTitle, adminFetch, btnCls, btnGhostCls, inputCls, useAdmin } from "@/components/admin/kit";

interface SettingView {
  key: string;
  label: string;
  group: string;
  kind: "model" | "usd" | "int" | "bool";
  help: string;
  default: string;
  value: string;
  source: "admin" | "env" | "default";
}

interface ModelPrice {
  id: string;
  in: number;
  out: number;
}

const GROUP_HELP: Record<string, string> = {
  Credits: "What each action costs a student. Applies to the next request.",
  Limits: "Spend caps per request, and how hard a student or the server can be pushed.",
  Models: "Which model does each job. Only priced models are allowed, so the budget planner never guesses.",
};

export default function SettingsPage() {
  const { data, error, reload, setData } = useAdmin<{ settings: SettingView[]; models: ModelPrice[] }>("/api/admin/settings");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const groups = useMemo(() => {
    const m = new Map<string, SettingView[]>();
    for (const s of data?.settings ?? []) m.set(s.group, [...(m.get(s.group) ?? []), s]);
    return [...m.entries()];
  }, [data]);

  const dirty = Object.keys(edits).length > 0;

  const save = async (batch: Record<string, string>) => {
    setSaving(true);
    setErrors({});
    setSaveError(null);
    try {
      const r = await adminFetch<{ settings: SettingView[] }>("/api/admin/settings", { method: "PUT", body: JSON.stringify({ edits: batch }) });
      setData((d) => (d ? { ...d, settings: r.settings } : d));
      setEdits({});
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      if (e instanceof AdminFetchError && e.body?.errors) setErrors(e.body.errors as Record<string, string>);
      setSaveError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const price = (id: string) => data?.models.find((m) => m.id === id);

  return (
    <>
      <PageTitle
        title="Settings"
        sub="A value set here beats the server's environment, which beats the built-in default. Changes apply within seconds."
      />
      <ErrorNote error={error} retry={reload} />

      {groups.map(([group, items]) => (
        <section key={group} className="mb-8">
          <div className="mb-3 flex items-baseline justify-between gap-3 border-b border-rule pb-1.5">
            <h2 className="font-sans text-base font-semibold text-ink">{group}</h2>
            <p className="hidden font-sans text-xs text-ink-2 sm:block">{GROUP_HELP[group]}</p>
          </div>
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
            {items.map((s) => {
              const value = edits[s.key] ?? s.value;
              const changed = s.key in edits;
              const p = s.kind === "model" ? price(value) : null;
              return (
                <div key={s.key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor={s.key} className="font-sans text-sm text-ink">
                      {s.label}
                    </label>
                    <span className="flex items-center gap-1.5">
                      {changed ? <Badge tone="work">unsaved</Badge> : s.source === "admin" ? <Badge tone="work">set here</Badge> : s.source === "env" ? <Badge>from env</Badge> : null}
                      {s.source === "admin" && !changed ? (
                        <button
                          type="button"
                          className="font-sans text-[0.6875rem] text-ink-2 hover:text-mark"
                          title={`Back to ${s.default}`}
                          onClick={() => void save({ [s.key]: "" })}
                        >
                          reset
                        </button>
                      ) : null}
                    </span>
                  </div>
                  {s.kind === "model" ? (
                    <select
                      id={s.key}
                      value={value}
                      onChange={(e) => setEdits((x) => ({ ...x, [s.key]: e.target.value }))}
                      className={`${inputCls} font-mono text-xs ${errors[s.key] ? "border-mark" : ""}`}
                    >
                      {!data?.models.some((m) => m.id === value) ? <option value={value}>{value} (unpriced)</option> : null}
                      {data?.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.id} — ${m.in}/${m.out} per M
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="flex items-center gap-2">
                      {s.kind === "usd" ? <span className="font-mono text-sm text-ink-2">$</span> : null}
                      <input
                        id={s.key}
                        inputMode="decimal"
                        value={value}
                        onChange={(e) => setEdits((x) => ({ ...x, [s.key]: e.target.value }))}
                        className={`${inputCls} w-32 font-mono ${errors[s.key] ? "border-mark" : ""}`}
                      />
                      {s.group === "Credits" ? <span className="font-sans text-xs text-ink-2">credits</span> : null}
                    </div>
                  )}
                  <p className="font-sans text-xs text-ink-2">
                    {errors[s.key] ? <span className="text-mark">{errors[s.key]} </span> : null}
                    {s.help}
                    {p ? ` $${p.in} in / $${p.out} out per million tokens.` : ""}
                    {!changed && s.source !== "default" ? <span className="opacity-70"> Default {s.default}.</span> : null}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {data ? (
        <div className="sticky bottom-0 -mx-4 flex items-center gap-3 border-t border-rule bg-paper/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
          <button type="button" className={btnCls} disabled={!dirty || saving} onClick={() => void save(edits)}>
            {saving ? "Saving…" : dirty ? `Save ${Object.keys(edits).length} change${Object.keys(edits).length === 1 ? "" : "s"}` : "Saved"}
          </button>
          {dirty ? (
            <button
              type="button"
              className={btnGhostCls}
              onClick={() => {
                setEdits({});
                setErrors({});
              }}
            >
              Discard
            </button>
          ) : null}
          {saved ? <span className="rise font-sans text-sm text-work">Saved. New requests use it now.</span> : null}
          {saveError ? <span className="font-sans text-sm text-mark">{saveError}</span> : null}
        </div>
      ) : null}
    </>
  );
}
