"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { SolutionView } from "@/components/SolutionView";
import { StudyPanel } from "@/components/study/StudyPanel";
import { StudyProvider } from "@/components/study/StudyContext";
import { TranscriptEditor } from "@/components/compose/TranscriptEditor";
import { AttemptReviewCard } from "@/components/tryfirst/AttemptReviewCard";
import { TryFirstPanel } from "@/components/tryfirst/TryFirstPanel";
import { setPendingSolve } from "@/lib/solve-input";
import { deleteSolve, getSolve, type SolveRecord, titleOf } from "@/lib/history";
import { useRouter } from "next/navigation";

type State = { status: "loading" } | { status: "missing" } | { status: "ready"; record: SolveRecord };

/**
 * A saved solve, reopened.
 *
 * Renders through the same `SolutionView` as a live solve — the record keeps
 * the full classification and solution, so there is nothing to reconstruct and
 * no second code path for saved output to drift down.
 */
export function SavedSolution({ id }: { id: string }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;
    void getSolve(id).then((record) => {
      if (cancelled) return;
      setState(record ? { status: "ready", record } : { status: "missing" });
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const record = state.status === "ready" ? state.record : null;
  const setRecord = (r: SolveRecord) => setState({ status: "ready", record: r });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader
        action={
          <Link
            href="/solve"
            className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm font-medium text-ink hover:border-work"
          >
            New question
          </Link>
        }
      />

      {state.status === "loading" ? (
        <p className="eyebrow pulsing py-8">Opening</p>
      ) : null}

      {state.status === "missing" ? (
        <div className="flex flex-1 flex-col items-start gap-4 py-10">
          <div className="rounded-lg border border-rule bg-card p-4">
            <h1 className="eyebrow mb-1.5">Not here</h1>
            <p className="font-sans text-sm text-ink">
              This solution isn&apos;t in your account. It may have been
              deleted, or it belongs to someone else.
            </p>
          </div>
          <Link
            href="/history"
            className="rounded-lg bg-ink px-4 py-2.5 font-sans text-sm font-medium text-paper hover:opacity-90"
          >
            See what is saved
          </Link>
        </div>
      ) : null}

      {record ? (
        <>
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-sans text-lg font-semibold tracking-tight text-ink">
                {titleOf(record)}
              </h1>
              <p className="eyebrow mt-1">
                Solved{" "}
                {new Date(record.at).toLocaleString(undefined, {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                void deleteSolve(record.id).then(() => router.push("/history"));
              }}
              className="shrink-0 rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink-2 hover:border-mark hover:text-mark"
            >
              Delete
            </button>
          </div>

          {record.thumb ? (
            // The photo as submitted. Worth keeping: when a saved answer looks
            // wrong months later, the first question is always whether the
            // photo was the problem.
            <details className="mb-6 rounded-lg border border-rule bg-card">
              <summary className="cursor-pointer px-3 py-2 font-sans text-xs font-medium text-ink-2 hover:text-ink">
                The photo
              </summary>
              {/* A stored data URL: no remote fetch for next/image to optimise. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={record.thumb}
                alt="The question as photographed"
                className="max-h-80 w-full border-t border-rule object-contain p-3"
              />
            </details>
          ) : null}

          {record.locked ? (
            <TryFirstPanel record={record} onChange={setRecord} />
          ) : (
            <>
              {record.attempts?.length ? (
                <div className="mb-6 flex flex-col gap-3">
                  {record.attempts
                    .map((a, i) => ({ a, i }))
                    .reverse()
                    .map(({ a, i }, k) => (
                      <AttemptReviewCard key={a.id} attempt={a} index={i} solutionOpen compact={k > 0} />
                    ))}
                </div>
              ) : record.tryFirst && record.gaveUp ? (
                <p className="mb-6 rounded-lg border border-rule bg-card px-4 py-2.5 font-sans text-sm text-ink-2">
                  You opened this one without an attempt. Next time, try uploading even a half-finished attempt — finding the
                  exact line you got stuck on is the useful part.
                </p>
              ) : null}

              <div className="mb-5">
                <TranscriptEditor
                  classification={record.classification}
                  onResolve={(edited) => {
                    setPendingSolve({ kind: "edit", classification: edited, image: null, instruction: record.instruction ?? "", tryFirst: false });
                    router.push("/solve");
                  }}
                />
              </div>

              <StudyProvider
                classification={record.classification}
                solution={record.solution}
                recordId={record.id}
                initial={{ thread: record.thread, explanations: record.explanations, practice: record.practice }}
              >
                <SolutionView
                  classification={record.classification}
                  tier={record.tier}
                  draft={record.solution}
                  streaming={false}
                  meta={record.meta}
                />
                <StudyPanel />
              </StudyProvider>
            </>
          )}
        </>
      ) : null}
    </main>
  );
}
