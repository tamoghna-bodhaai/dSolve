"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { SolveRow } from "@/components/SolveRow";
import { ImportBanner } from "@/components/ImportBanner";
import {
  clearSolves,
  deleteSolve,
  groupByDay,
  listSolves,
  matchesQuery,
  type SolveRecord,
} from "@/lib/history";
import type { Classification } from "@/lib/schemas";

type Filter = "all" | Classification["subject"];

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "mathematics", label: "Maths" },
  { value: "physics", label: "Physics" },
  { value: "chemistry", label: "Chemistry" },
];

export default function HistoryPage() {
  const [records, setRecords] = useState<SolveRecord[] | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(() => {
    void listSolves()
      .then((r) => {
        setRecords(r);
        setLoadError(null);
      })
      .catch((err: unknown) => setLoadError(err instanceof Error ? err.message : "Couldn't load your solutions."));
  }, []);

  useEffect(load, [load]);

  const remove = useCallback((id: string) => {
    // Optimistic: the row disappears on tap, because waiting on a network
    // round-trip reads as a dropped tap. A failure brings it back.
    setRecords((prev) => (prev ? prev.filter((r) => r.id !== id) : prev));
    void deleteSolve(id).catch(load);
  }, [load]);

  const clearAll = useCallback(() => {
    setRecords([]);
    setConfirmingClear(false);
    void clearSolves().catch(load);
  }, [load]);

  const groups = useMemo(() => {
    if (!records) return [];
    const visible = records.filter(
      (r) =>
        (filter === "all" || r.classification.subject === filter) && matchesQuery(r, query),
    );
    return groupByDay(visible);
  }, [records, filter, query]);

  const shown = groups.reduce((n, g) => n + g.items.length, 0);
  const filtering = query.trim().length > 0 || filter !== "all";

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader
        savedHref={null}
        action={
          <Link
            href="/solve"
            className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm font-medium text-ink hover:border-work"
          >
            New question
          </Link>
        }
      />

      <div className="mb-6 flex items-baseline justify-between gap-3">
        <h1 className="font-sans text-lg font-semibold tracking-tight text-ink">
          Saved solutions
        </h1>
        {records && records.length > 0 ? (
          <p className="eyebrow">
            {filtering ? `${shown} of ${records.length}` : `${records.length}`}
          </p>
        ) : null}
      </div>

      <ImportBanner onImported={load} />

      {loadError ? (
        <div className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-mark bg-mark-soft p-3 font-sans text-sm text-ink">
          <span>{loadError}</span>
          <button type="button" onClick={load} className="shrink-0 font-medium text-work hover:underline">
            Retry
          </button>
        </div>
      ) : null}

      {records && records.length > 0 ? (
        <>
          <div className="mb-5 flex flex-col gap-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search topic, question or answer"
              aria-label="Search saved solutions"
              className="w-full rounded-lg border border-rule bg-card px-3 py-2 font-sans text-sm text-ink placeholder:text-ink-2"
            />

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by subject">
              {FILTERS.map((f) => {
                const active = filter === f.value;
                return (
                  <button
                    key={f.value}
                    type="button"
                    onClick={() => setFilter(f.value)}
                    aria-pressed={active}
                    className={`rounded-full px-3 py-1 font-mono text-[0.6875rem] uppercase tracking-wider transition-colors ${
                      active
                        ? "bg-work text-paper"
                        : "border border-rule text-ink-2 hover:border-work hover:text-work"
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          {shown === 0 ? (
            <p className="py-8 text-center font-sans text-sm text-ink-2">
              Nothing matches that. Try a different word, or clear the filter.
            </p>
          ) : (
            <div className="flex flex-col gap-7">
              {groups.map((g) => (
                <section key={g.label}>
                  <h2 className="eyebrow mb-1.5">{g.label}</h2>
                  <ul className="flex flex-col divide-y divide-rule border-y border-rule">
                    {g.items.map((r) => (
                      <SolveRow key={r.id} record={r} onDelete={remove} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}

          <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
            <p className="font-mono text-[0.6875rem] leading-relaxed text-ink-2">
              Saved to your account · available on any device you sign in on
            </p>

            {confirmingClear ? (
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={clearAll}
                  className="rounded-md bg-mark px-2.5 py-1.5 font-sans text-xs font-medium text-on-mark hover:opacity-90"
                >
                  Delete all {records.length}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  className="font-sans text-xs font-medium text-ink-2 hover:text-ink"
                >
                  Keep them
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingClear(true)}
                className="font-sans text-xs font-medium text-ink-2 hover:text-mark"
              >
                Delete everything
              </button>
            )}
          </footer>
        </>
      ) : null}

      {records && records.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 py-16 text-center">
          <p className="font-sans text-sm text-ink-2">
            Nothing saved yet. Every question you solve is kept here
            automatically.
          </p>
          <Link
            href="/solve"
            className="rounded-lg bg-ink px-4 py-2.5 font-sans text-sm font-medium text-paper hover:opacity-90"
          >
            Solve a question
          </Link>
        </div>
      ) : null}

      {records === null && !loadError ? <p className="eyebrow pulsing py-8">Loading saved solutions</p> : null}
    </main>
  );
}
