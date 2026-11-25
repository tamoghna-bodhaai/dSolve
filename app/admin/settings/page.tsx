"use client";

import Link from "next/link";
import { ErrorNote, PageTitle } from "@/components/admin/kit";
import { Field, SaveBar, useSettingsForm } from "@/components/admin/settings-form";

const GROUPS: { id: string; help: string }[] = [
  { id: "Credits", help: "What each action costs a student. Applies to the next request." },
  { id: "Limits", help: "Spend caps per request, and how hard a student or the server can be pushed." },
];

const isGeneral = (group: string) => GROUPS.some((g) => g.id === group);

export default function SettingsPage() {
  const form = useSettingsForm();
  const { data, error, reload, byGroup } = form;
  const generalKeys = new Set((data?.settings ?? []).filter((s) => isGeneral(s.group)).map((s) => s.key));

  return (
    <>
      <PageTitle
        title="Settings"
        sub="A value set here beats the server's environment, which beats the built-in default. Changes apply within seconds."
      />
      <ErrorNote error={error} retry={reload} />

      <Link
        href="/admin/models"
        className="mb-8 flex items-center justify-between gap-3 rounded-xl border border-rule bg-card px-5 py-4 hover:border-work"
      >
        <span>
          <span className="block font-sans text-sm font-semibold text-ink">Model configuration</span>
          <span className="block font-sans text-xs text-ink-2">
            Which LLM does each job, with its fallbacks, token limits, reasoning, spend caps and the price catalogue.
          </span>
        </span>
        <span className="font-sans text-sm text-work">Models →</span>
      </Link>

      {GROUPS.map(({ id, help }) => (
        <section key={id} className="mb-8 rounded-xl border border-rule bg-card p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="font-sans text-lg font-semibold text-ink">{id}</h2>
            <p className="font-sans text-sm text-ink-2">{help}</p>
          </div>
          <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
            {(byGroup.get(id) ?? []).map((s) => (
              <Field key={s.key} {...form.fieldProps(s)} />
            ))}
          </div>
        </section>
      ))}

      {data ? <SaveBar form={form} scope={(k) => generalKeys.has(k)} /> : null}
    </>
  );
}
