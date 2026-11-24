"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { MathMarkdown } from "@/components/MathMarkdown";
import { Practice } from "@/components/study/Practice";
import { StudyProvider } from "@/components/study/StudyContext";
import { getSolve, type SolveRecord, titleOf } from "@/lib/history";

type State = { status: "loading" } | { status: "missing" } | { status: "ready"; record: SolveRecord };

export function PracticePage({ id }: { id: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void getSolve(id).then((record) => {
      if (!cancelled) setState(record ? { status: "ready", record } : { status: "missing" });
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const record = state.status === "ready" ? state.record : null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader
        action={
          <Link
            href={`/s/${id}`}
            className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm font-medium text-ink hover:border-work"
          >
            ← Solution
          </Link>
        }
      />

      {state.status === "loading" ? <p className="eyebrow pulsing py-8">Opening</p> : null}

      {state.status === "missing" ? (
        <div className="flex flex-1 flex-col items-start gap-4 py-10">
          <div className="rounded-lg border border-rule bg-card p-4">
            <h1 className="eyebrow mb-1.5">Not here</h1>
            <p className="font-sans text-sm text-ink">
              This solve isn&apos;t saved in this browser, so there is nothing to practise from.
            </p>
          </div>
          <Link href="/history" className="rounded-lg bg-ink px-4 py-2.5 font-sans text-sm font-medium text-paper hover:opacity-90">
            See what is saved
          </Link>
        </div>
      ) : null}

      {record ? (
        <>
          <div className="mb-6">
            <p className="eyebrow">Practise similar</p>
            <h1 className="mt-1 font-sans text-lg font-semibold tracking-tight text-ink">
              {record.classification.topic || titleOf(record)}
            </h1>
          </div>

          <details className="mb-6 rounded-lg border border-rule bg-card">
            <summary className="cursor-pointer px-3 py-2 font-sans text-xs font-medium text-ink-2 hover:text-ink">
              The original question
            </summary>
            <div className="border-t border-rule px-3 py-3">
              <MathMarkdown className="text-sm text-ink">{record.classification.questionText}</MathMarkdown>
            </div>
          </details>

          <StudyProvider
            classification={record.classification}
            solution={record.solution}
            recordId={record.id}
            initial={{ thread: record.thread, explanations: record.explanations, practice: record.practice }}
          >
            <Practice />
          </StudyProvider>
        </>
      ) : null}
    </main>
  );
}
