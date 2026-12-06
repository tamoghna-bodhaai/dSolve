"use client";

import { useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Composer } from "@/components/compose/Composer";
import { LiveLines } from "@/components/live/LiveLines";
import { LIVE_EXAMPLE } from "@/components/live/LivePromo";
import { LiveSession } from "@/components/live/LiveSession";
import { setBalance } from "@/lib/account";
import { readEvents } from "@/lib/events";
import type { Classification } from "@/lib/schemas";
import { type SolveInput, solveBody } from "@/lib/solve-input";

/**
 * dSolve Live, from a new question. The question is solved out of sight
 * through the ordinary try-first path; the student starts on paper meanwhile.
 */
export default function LivePage() {
  const [reading, setReading] = useState(false);
  const [classification, setClassification] = useState<Classification | null>(null);
  const [solveId, setSolveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const start = async (input: SolveInput) => {
    const controller = new AbortController();
    abort.current = controller;
    setReading(true);
    setError(null);
    const fail = (message: string) => {
      setError(message);
      setClassification(null);
    };
    try {
      const res = await fetch("/api/solve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(solveBody(input)),
        signal: controller.signal,
      });
      if (!res.body) throw new Error();
      let settled = false;
      for await (const ev of readEvents(res.body, controller.signal)) {
        if (ev.t === "classification") setClassification(ev.classification);
        else if (ev.t === "credits") setBalance(ev.balance);
        else if (ev.t === "locked") {
          settled = true;
          setSolveId(ev.id);
          // A reload should come back to this session, not to an empty page.
          window.history.replaceState(null, "", `/live/${ev.id}`);
        } else if (ev.t === "no-question" || ev.t === "error") {
          settled = true;
          fail(ev.message);
        }
      }
      if (!settled) fail("dSolve couldn't prepare this question. Any credits were refunded. Try again.");
    } catch {
      if (!controller.signal.aborted) fail("Couldn't reach dSolve. Check your connection and try again.");
    } finally {
      setReading(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader />
      {classification ? (
        <LiveSession solveId={solveId} classification={classification} />
      ) : reading ? (
        <p role="status" className="eyebrow pulsing py-8">Reading the question</p>
      ) : (
        <>
          <div className="mb-8 grid items-center gap-6 sm:grid-cols-2">
            <div>
              <h1 className="font-sans text-3xl font-semibold tracking-tight text-ink">dSolve Live</h1>
              <p className="mt-2 font-sans text-base text-ink">
                Add a question, then solve it on paper with your phone watching. Good lines get a tick, a wrong one gets marked, and a
                hint appears when you need one.
              </p>
              <p className="mt-2 hidden font-sans text-sm text-ink-2 pointer-fine:block">
                Start with the question. The QR code to connect your phone comes next.
              </p>
            </div>
            <div aria-hidden>
              <LiveLines live={LIVE_EXAMPLE} />
            </div>
          </div>
          {error ? (
            <p role="alert" className="mb-4 rounded-lg border border-mark bg-mark-soft p-4 font-sans text-sm text-ink">
              {error}
            </p>
          ) : null}
          <Composer live onSubmit={(i) => void start(i)} />
        </>
      )}
    </main>
  );
}
