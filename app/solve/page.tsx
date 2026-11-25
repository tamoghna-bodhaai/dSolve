"use client";

import { useUser } from "@clerk/nextjs";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnswerBar } from "@/components/AnswerBar";
import { AppHeader } from "@/components/AppHeader";
import { Composer } from "@/components/compose/Composer";
import { TranscriptEditor } from "@/components/compose/TranscriptEditor";
import { TryFirstWaiting } from "@/components/tryfirst/TryFirstWaiting";
import { SolveRow } from "@/components/SolveRow";
import { StudyPanel } from "@/components/study/StudyPanel";
import { StudyProvider } from "@/components/study/StudyContext";
import { type SolutionDraft, SolutionView } from "@/components/SolutionView";
import { TopProgress } from "@/components/TopProgress";
import { type CheckResult, readEvents, type SolveMeta } from "@/lib/events";
import { setBalance, useAccount } from "@/lib/account";
import { displayName } from "@/lib/username";
import { clearDraft } from "@/lib/compose-draft";
import { listSolves, type SolveRecord } from "@/lib/history";
import type { Classification, Visual } from "@/lib/schemas";
import { type SolveInput, solveBody, takePendingSolve } from "@/lib/solve-input";
import { useRouter } from "next/navigation";

type Phase = "idle" | "solving" | "done" | "failed";

/** How many saved solves the landing screen shows before deferring to /history. */
const RECENT_SHOWN = 4;

export default function Page() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [classification, setClassification] = useState<Classification | null>(null);
  const [tier, setTier] = useState<SolveMeta["tier"]>(null);
  const [draft, setDraft] = useState<SolutionDraft>({});
  /** Diagrams drawn by the diagram agents, by step index, as they arrive. */
  const [visuals, setVisuals] = useState<Record<number, Visual | "failed">>({});
  const [check, setCheck] = useState<CheckResult | null>(null);
  /** Shown while a replacement solver attempt runs. */
  const [notice, setNotice] = useState<string | null>(null);
  const [meta, setMeta] = useState<SolveMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Whether the same input is worth sending again (a dropped connection, a provider hiccup). */
  const [retryable, setRetryable] = useState(false);
  const [recent, setRecent] = useState<SolveRecord[]>([]);
  const [total, setTotal] = useState(0);
  /** The saved record for the current solve, once its write lands. */
  const [savedId, setSavedId] = useState<string | null>(null);
  /** What was submitted, so a corrected transcript can be re-solved with the same photo. */
  const [input, setInput] = useState<SolveInput | null>(null);
  /** Try-first: coarse progress while the withheld solution is written. */
  const [stage, setStage] = useState<"solving" | "checking" | "ready" | null>(null);
  const router = useRouter();

  const abortRef = useRef<AbortController | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);

  const refreshRecent = useCallback(() => {
    void listSolves()
      .then((all) => {
        setRecent(all.slice(0, RECENT_SHOWN));
        setTotal(all.length);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    // History is per account and fetched from the API after hydration.
    refreshRecent();
  }, [refreshRecent]);

  // Abandoning a solve mid-flight is routine on a phone. Cancel the request so
  // the server stops generating tokens nobody will read.
  useEffect(() => () => abortRef.current?.abort(), []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSavedId(null);
    setInput(null);
    setStage(null);
    setPhase("idle");
    setClassification(null);
    setTier(null);
    setDraft({});
    setVisuals({});
    setCheck(null);
    setNotice(null);
    setMeta(null);
    setError(null);
    setRetryable(false);
    refreshRecent();
  }, [refreshRecent]);

  const solve = useCallback(
    async (next: SolveInput) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setInput(next);
      setStage(null);
      setPhase("solving");
      setClassification(null);
      setDraft({});
      setVisuals({});
      setCheck(null);
      setNotice(null);
      setMeta(null);
      setError(null);
      setRetryable(false);
      setSavedId(null);
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });

      try {
        const res = await fetch("/api/solve", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(solveBody(next)),
          signal: controller.signal,
        });

        if (!res.body) throw new Error("The server sent no response body.");
        /** Set by any event that ends the stream on purpose. */
        let ended = false;

        for await (const ev of readEvents(res.body, controller.signal)) {
          switch (ev.t) {
            case "classification":
              setClassification(ev.classification);
              setTier(ev.tier);
              break;
            case "no-question":
              ended = true;
              setError(ev.message);
              setPhase("failed");
              break;
            case "partial":
              setDraft(ev.solution);
              break;
            case "visual":
              setVisuals((v) => ({ ...v, [ev.step]: ev.visual }));
              break;
            case "visual-failed":
              setVisuals((v) => ({ ...v, [ev.step]: "failed" }));
              break;
            case "check":
              setCheck(ev.check);
              break;
            case "restart":
              // A new solver attempt replaces everything drawn so far.
              setDraft({});
              setVisuals({});
              setNotice(ev.reason);
              break;
            case "solution":
              setNotice(null);
              setDraft(ev.solution);
              break;
            case "saved":
              // The server saved it; this id is the history entry and the
              // study panel's persistence target. The composer's draft has
              // become a saved solution, so it is no longer needed.
              setSavedId(ev.id);
              clearDraft();
              break;
            case "credits":
              setBalance(ev.balance);
              break;
            case "progress":
              setStage(ev.stage);
              break;
            case "locked":
              clearDraft();
              ended = true;
              // Try-first: the solution is saved but withheld. Its own page
              // holds the attempt flow, and is where history reopens it too.
              router.push(`/s/${ev.id}`);
              return;
            case "done":
              ended = true;
              setMeta(ev.meta);
              setPhase((p) => (p === "failed" ? p : "done"));
              break;
            case "error":
              ended = true;
              setError(ev.message);
              setRetryable(ev.retryable !== false);
              setPhase("failed");
              break;
          }
        }

        // A stream that ends without `done` or `error` means the connection
        // dropped mid-solve; say so rather than leaving a frozen spinner.
        if (!ended) {
          setRetryable(true);
          setError("The connection dropped before the solution arrived. If it had already finished it's in Saved; otherwise nothing was charged.");
          setPhase("failed");
        }
      } catch {
        if (controller.signal.aborted) return;
        setError("Couldn't reach dSolve. Check your connection and try again — nothing was charged.");
        setRetryable(true);
        setPhase("failed");
      }
    },
    [router],
  );

  // A re-solve started from a saved solution's page arrives here to stream.
  useEffect(() => {
    const pending = takePendingSolve();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- starting a handed-over solve after hydration
    if (pending) void solve(pending);
  }, [solve]);

  const showingSolution = phase === "solving" || phase === "done";

  // Steps stream in with a diagram *request*; the drawing arrives separately.
  // Merge the two so each step shows its diagram, or a placeholder while one
  // is still being drawn.
  const shownDraft = useMemo<SolutionDraft>(() => {
    if (!draft.steps) return draft;
    return {
      ...draft,
      steps: draft.steps.map((raw, i) => {
        const s = (raw ?? {}) as { visual?: unknown; diagram?: { type?: string } | null };
        const drawn = visuals[i];
        return {
          ...s,
          visual: s.visual ?? (drawn && drawn !== "failed" ? drawn : undefined),
          diagramPending: !s.visual && drawn === undefined && !!s.diagram?.type && phase === "solving",
        };
      }),
    };
  }, [draft, visuals, phase]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
      <div ref={topRef} />
      <TopProgress active={phase === "solving"} />

      <AppHeader
        savedLabel={total > 0 ? `Saved · ${total}` : "Saved"}
        action={
          showingSolution ? (
            <button
              type="button"
              onClick={reset}
              className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm font-medium text-ink hover:border-work"
            >
              New question
            </button>
          ) : null
        }
      />

      {phase === "idle" ? (
        // A fixed offset from the top rather than vertical centring: centred,
        // the whole column shifted every time content appeared (the preview,
        // a cropped photo, the options), and taps landed on the wrong control.
        <div className="flex flex-col pt-[2vh] sm:pt-[5vh]">
          <Welcome />
          <Composer onSubmit={(i) => void solve(i)} />

          <p className="mt-5 text-center font-sans text-sm text-ink-2">
            Step-by-step working with diagrams, for maths, physics and chemistry
            from class 6 to JEE and NEET.
          </p>

          {recent.length > 0 ? (
            <section className="mt-10">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h2 className="eyebrow">Recent</h2>
                {total > recent.length ? (
                  <Link
                    href="/history"
                    className="font-sans text-xs font-medium text-work hover:underline"
                  >
                    All {total} saved
                  </Link>
                ) : null}
              </div>
              <ul className="flex flex-col divide-y divide-rule border-y border-rule">
                {recent.map((r) => (
                  <SolveRow key={r.id} record={r} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      {showingSolution ? (
        <>
          {phase === "solving" && !classification ? <ReadingSkeleton /> : null}

          {notice && phase === "solving" ? (
            <p role="status" className="mb-4 font-sans text-sm text-ink-2">
              {notice}
            </p>
          ) : null}

          {classification && input && !input.tryFirst ? (
            <div className="mb-5">
              <TranscriptEditor
                key={`${classification.questionText.length}-${savedId ?? "live"}`}
                classification={classification}
                disabled={phase === "solving"}
                onResolve={(edited) =>
                  void solve({
                    kind: "edit",
                    classification: edited,
                    image: input.kind === "photo" || input.kind === "edit" ? input.image : null,
                    instruction: input.instruction,
                    tryFirst: false,
                  })
                }
              />
            </div>
          ) : null}

          {input?.tryFirst ? (
            <TryFirstWaiting classification={classification} stage={stage} />
          ) : phase === "done" && classification && draft.finalAnswer ? (
            <StudyProvider classification={classification} solution={draft} recordId={savedId}>
              <SolutionView
                classification={classification}
                tier={tier}
                draft={shownDraft}
                check={check}
                streaming={false}
                meta={meta}
              />
              <StudyPanel />
              <AnswerBar
                finalAnswer={draft.finalAnswer}
                answerChoice={draft.answerChoice}
                onNew={reset}
              />
            </StudyProvider>
          ) : (
            <SolutionView
              classification={classification}
              tier={tier}
              draft={shownDraft}
              check={check}
              streaming={phase === "solving"}
              meta={meta}
            />
          )}

          {phase === "solving" && classification && !draft.restatement && !input?.tryFirst ? (
            <ThinkingNote />
          ) : null}


        </>
      ) : null}

      {phase === "failed" ? (
        <div className="flex flex-col gap-5">
          <div className="rounded-lg border border-mark bg-mark-soft p-4">
            <h2 className="eyebrow mb-1.5">Didn&apos;t work</h2>
            <p role="alert" className="font-sans text-sm text-ink">
              {error ?? "Something went wrong. Please try again."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {retryable && input ? (
              <button
                type="button"
                onClick={() => void solve(input)}
                className="rounded-lg bg-ink px-4 py-3 font-sans text-base font-medium text-paper hover:opacity-90"
              >
                Try again
              </button>
            ) : null}
            {/* Back to the composer, which restores the photo or text from its draft. */}
            <button
              type="button"
              onClick={reset}
              className={
                retryable && input
                  ? "rounded-lg border border-rule px-4 py-3 font-sans text-base font-medium text-ink hover:border-work"
                  : "rounded-lg bg-ink px-4 py-3 font-sans text-base font-medium text-paper hover:opacity-90"
              }
            >
              {input?.kind === "text" ? "Edit the question" : "Change the photo"}
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}

function ReadingSkeleton() {
  return (
    <div className="flex flex-col gap-3">
      <p className="eyebrow pulsing">Reading the question</p>
      <div className="h-4 w-2/3 rounded bg-rule" />
      <div className="h-4 w-1/2 rounded bg-rule" />
    </div>
  );
}

function ThinkingNote() {
  return (
    <p className="eyebrow pulsing mt-6">Working through it — harder questions take longer</p>
  );
}

/** The greeting above the composer; holds its height while the account loads. */
function Welcome() {
  const account = useAccount();
  const { user } = useUser();
  return (
    <h1 className="mb-5 min-h-8 font-sans text-2xl font-semibold tracking-tight text-ink">
      {account ? (
        <span className="rise inline-block">Welcome, {displayName(account.email, user?.unsafeMetadata.displayName)}</span>
      ) : null}
    </h1>
  );
}
