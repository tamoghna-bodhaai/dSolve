"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ClassificationChip } from "@/components/ClassificationChip";
import { MathMarkdown } from "@/components/MathMarkdown";
import { setBalance, useAccount } from "@/lib/account";
import { type SolveRecord, tryFirstAction } from "@/lib/history";
import { type PreparedImage, UnsupportedImageError, prepareImage } from "@/lib/image";
import { AttemptReviewCard } from "./AttemptReviewCard";

/**
 * A try-first solve that is still locked. Everything here is about the
 * student's own attempt: the question, a hint if they want one, uploading
 * their working, and the marked result. The way out ("I'm stuck") is always
 * visible but takes a second tap, so it is a choice and never a reflex.
 */
export function TryFirstPanel({ record, onChange }: { record: SolveRecord; onChange: (r: SolveRecord) => void }) {
  const account = useAccount();
  const c = record.classification;
  const attempts = record.attempts ?? [];
  const [photo, setPhoto] = useState<PreparedImage | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const [busy, setBusy] = useState(false);
  const camera = useRef<HTMLInputElement | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const price = account?.prices.attempt ?? 1;

  const pick = async (f: File | null | undefined) => {
    if (!f) return;
    setError(null);
    try {
      setPhoto(await prepareImage(f));
    } catch (e) {
      setError(e instanceof UnsupportedImageError ? e.message : "That photo couldn't be read. Try again.");
    }
  };

  const check = async () => {
    if (!photo) return;
    setChecking(true);
    setError(null);
    try {
      const res = await fetch("/api/attempt", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ solveId: record.id, image: photo.dataUrl }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; solve?: SolveRecord; balance?: number };
      if (!res.ok || !body.solve) throw new Error(body.error ?? "Couldn't check your working. Try again.");
      if (typeof body.balance === "number") setBalance(body.balance);
      setPhoto(null);
      onChange(body.solve);
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check your working.");
    } finally {
      setChecking(false);
    }
  };

  const act = async (action: "hint" | "give-up") => {
    setBusy(true);
    try {
      onChange(await tryFirstAction(record.id, action));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const last = attempts[attempts.length - 1];

  return (
    <div className="flex flex-col gap-5">
      <ClassificationChip classification={c} tier={null} />

      <section className="rounded-lg border-2 border-work bg-card p-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="eyebrow text-work">Try it first · solution locked</p>
          <span aria-hidden className="font-mono text-xs text-work">🔒</span>
        </div>
        <MathMarkdown className="text-ink">{c.questionText}</MathMarkdown>
        {c.options.length ? (
          <ol className="mt-2 grid gap-1 sm:grid-cols-2">
            {c.options.map((o, i) => (
              <li key={i} className="flex gap-2 text-sm">
                <span className="font-mono text-ink-2">{String.fromCharCode(65 + i)})</span>
                <MathMarkdown className="text-ink">{o}</MathMarkdown>
              </li>
            ))}
          </ol>
        ) : null}
      </section>

      <Link
        href={`/live/${record.id}`}
        className="flex items-center justify-between gap-3 rounded-lg bg-work px-4 py-3 font-sans text-sm font-medium text-paper hover:opacity-90"
      >
        <span>Work on this live, with a tutor watching your page</span>
        <span aria-hidden>→</span>
      </Link>

      {last ? <AttemptReviewCard attempt={last} index={attempts.length - 1} solutionOpen={false} /> : null}

      {/* The hint is the solution's own approach line: the strategy, no working. */}
      {record.hintUsed && record.solution.approach ? (
        <section className="rise rounded-lg border border-rule bg-card p-4">
          <p className="eyebrow mb-1.5">Hint · the approach</p>
          <MathMarkdown className="text-ink">{record.solution.approach}</MathMarkdown>
        </section>
      ) : null}

      <section className="rounded-lg border border-rule bg-card p-4">
        <h2 className="font-sans text-base font-semibold text-ink">
          {attempts.length === 0 ? "Upload your working" : "Have another go"}
        </h2>
        <p className="mt-1 font-sans text-sm text-ink-2">
          Photograph your whole working, not just the answer — dSolve finds the first line that goes wrong.
        </p>

        {photo ? (
          <div className="mt-3 flex flex-col gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- client-side data URL */}
            <img src={photo.dataUrl} alt="Your working" className="max-h-[50vh] w-full rounded-md border border-rule object-contain" />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void check()}
                disabled={checking || (account ? account.credits < price : false)}
                className="flex-1 rounded-lg bg-ink px-4 py-3 font-sans text-sm font-medium text-paper hover:opacity-90 disabled:opacity-40"
              >
                {checking ? "Reading your working…" : `Check my working · ${price} credit${price === 1 ? "" : "s"}`}
              </button>
              <button
                type="button"
                onClick={() => setPhoto(null)}
                disabled={checking}
                className="rounded-lg border border-rule px-4 py-3 font-sans text-sm font-medium text-ink hover:border-work disabled:opacity-40"
              >
                Retake
              </button>
            </div>
            {checking ? <p className="eyebrow pulsing">Marking line by line — about 15 seconds</p> : null}
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => camera.current?.click()}
              className="flex-1 rounded-lg bg-ink px-4 py-3 font-sans text-sm font-medium text-paper hover:opacity-90"
            >
              Photograph my working
            </button>
            <button
              type="button"
              onClick={() => file.current?.click()}
              className="rounded-lg border border-rule-strong px-4 py-3 font-sans text-sm font-medium text-ink hover:border-work"
            >
              Choose image
            </button>
          </div>
        )}
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        {error ? <p role="alert" className="mt-3 font-sans text-sm text-mark">{error}</p> : null}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
        {!record.hintUsed ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void act("hint")}
            className="rounded-md border border-rule px-3 py-2 font-sans text-sm font-medium text-ink hover:border-work hover:text-work disabled:opacity-40"
          >
            Give me a hint <span className="text-ink-2">· free</span>
          </button>
        ) : (
          <span />
        )}
        {confirmGiveUp ? (
          <span className="flex items-center gap-2">
            <span className="font-sans text-sm text-ink-2">Show the full solution?</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void act("give-up")}
              className="rounded-md bg-mark px-3 py-2 font-sans text-sm font-medium text-on-mark hover:opacity-90"
            >
              Yes, show me
            </button>
            <button type="button" onClick={() => setConfirmGiveUp(false)} className="font-sans text-sm text-ink-2 hover:text-ink">
              Keep trying
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setConfirmGiveUp(true)} className="font-sans text-sm font-medium text-ink-2 hover:text-mark">
            I&apos;m stuck — show me the solution
          </button>
        )}
      </div>
    </div>
  );
}
