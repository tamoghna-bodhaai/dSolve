"use client";

import { ClassificationChip } from "@/components/ClassificationChip";
import { MathMarkdown } from "@/components/MathMarkdown";
import type { Classification } from "@/lib/schemas";

/**
 * Try-first, while the hidden solution is being written. The question is
 * shown the moment intake reads it so the student can start on paper at
 * once; the solution itself never reaches this browser until they attempt it.
 */
export function TryFirstWaiting({
  classification,
  stage,
}: {
  classification: Classification | null;
  stage: "solving" | "checking" | "ready" | null;
}) {
  const steps = [
    { key: "read", label: "Read your question", done: !!classification },
    { key: "solve", label: "Writing a solution (hidden from you)", done: stage === "checking" || stage === "ready", active: !!classification && (stage === null || stage === "solving") },
    { key: "check", label: "Double-checking the answer", done: stage === "ready", active: stage === "checking" },
  ];

  return (
    <div className="flex flex-col gap-5">
      {classification ? <ClassificationChip classification={classification} tier={null} /> : null}

      <section className="rise rounded-lg border-2 border-work bg-card p-4">
        <p className="eyebrow mb-2 text-work">Try it first</p>
        {classification ? (
          <>
            <MathMarkdown className="text-ink">{classification.questionText}</MathMarkdown>
            {classification.options.length ? (
              <ol className="mt-2 grid gap-1 sm:grid-cols-2">
                {classification.options.map((o, i) => (
                  <li key={i} className="flex gap-2 text-sm">
                    <span className="font-mono text-ink-2">{String.fromCharCode(65 + i)})</span>
                    <MathMarkdown className="text-ink">{o}</MathMarkdown>
                  </li>
                ))}
              </ol>
            ) : null}
            <p className="mt-4 border-t border-rule pt-3 font-sans text-sm text-ink">
              Get a pen and start working on paper now. When you&apos;re done, photograph your working — dSolve will tell you whether it&apos;s right and exactly where it went off track.
            </p>
          </>
        ) : (
          <p className="eyebrow pulsing">Reading the question</p>
        )}
      </section>

      <ol className="flex flex-col gap-2" aria-label="Progress">
        {steps.map((s) => (
          <li key={s.key} className="flex items-center gap-2.5 font-sans text-sm">
            <span
              aria-hidden
              className={`flex h-5 w-5 items-center justify-center rounded-full border text-[0.625rem] ${
                s.done ? "border-work bg-work text-paper" : s.active ? "pulsing border-work text-work" : "border-rule text-ink-2"
              }`}
            >
              {s.done ? "✓" : ""}
            </span>
            <span className={s.done ? "text-ink" : s.active ? "text-ink" : "text-ink-2"}>{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="font-sans text-xs text-ink-2">You can leave this page — the solution is saved, locked, in your history.</p>
    </div>
  );
}
