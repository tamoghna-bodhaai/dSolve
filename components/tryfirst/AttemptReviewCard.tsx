"use client";

import { MathMarkdown } from "@/components/MathMarkdown";
import type { AttemptView } from "@/lib/history";

const VERDICT: Record<AttemptView["verdict"], { label: string; tone: string; icon: string }> = {
  correct: { label: "Correct", tone: "border-work bg-work-soft text-work", icon: "✓" },
  partial: { label: "Nearly there", tone: "border-work bg-work-soft text-work", icon: "≈" },
  incorrect: { label: "Not yet", tone: "border-mark bg-mark-soft text-mark", icon: "✗" },
  unreadable: { label: "Couldn't read it", tone: "border-rule text-ink-2", icon: "?" },
  "off-topic": { label: "Not this question", tone: "border-rule text-ink-2", icon: "?" },
};

/**
 * One marked attempt. The first wrong line is the centre of it — quoted in
 * the student's own working, in red, with the reason underneath — because
 * "you went wrong here" teaches more than any amount of "the answer is".
 * Once the solution is open, it links to the step that does that line right.
 */
export function AttemptReviewCard({
  attempt,
  index,
  solutionOpen,
  compact = false,
}: {
  attempt: AttemptView;
  index: number;
  solutionOpen: boolean;
  compact?: boolean;
}) {
  const v = VERDICT[attempt.verdict];
  const r = attempt.review;
  return (
    <article className="rise rounded-lg border border-rule bg-card">
      <header className="flex items-center justify-between gap-3 border-b border-rule px-4 py-2.5">
        <span className="eyebrow">Your attempt {index + 1}</span>
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-sans text-xs font-medium ${v.tone}`}>
          <span aria-hidden>{v.icon}</span>
          {v.label}
        </span>
      </header>
      <div className="flex flex-col gap-3 px-4 py-3">
        <p className="font-sans text-sm text-ink">{r.summary}</p>

        {r.firstError ? (
          <div className="rounded-md border-l-2 border-mark bg-mark-soft px-3 py-2">
            <p className="eyebrow mb-1 text-mark">Where it went off track</p>
            <MathMarkdown className="font-serif text-sm text-ink line-through decoration-mark/60">{r.firstError.quote}</MathMarkdown>
            <MathMarkdown className="mt-1.5 text-sm text-ink">{r.firstError.explanation}</MathMarkdown>
            {solutionOpen && r.firstError.stepIndex !== null ? (
              <a href={`#step-${r.firstError.stepIndex + 1}`} className="mt-1.5 inline-block font-sans text-xs font-medium text-work hover:underline">
                See step {r.firstError.stepIndex + 1}, where this is done right →
              </a>
            ) : null}
          </div>
        ) : null}

        {!compact && (r.strengths.length || r.fixes.length) ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {r.strengths.length ? (
              <div>
                <p className="eyebrow mb-1">What you got right</p>
                <ul className="flex flex-col gap-1">
                  {r.strengths.map((s, i) => (
                    <li key={i} className="flex gap-2 text-sm text-ink">
                      <span aria-hidden className="text-work">+</span>
                      <MathMarkdown>{s}</MathMarkdown>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {r.fixes.length ? (
              <div>
                <p className="eyebrow mb-1">Try this</p>
                <ul className="flex flex-col gap-1">
                  {r.fixes.map((s, i) => (
                    <li key={i} className="flex gap-2 text-sm text-ink">
                      <span aria-hidden className="text-ink-2">→</span>
                      <MathMarkdown>{s}</MathMarkdown>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {!compact && r.transcript ? (
          <details>
            <summary className="cursor-pointer font-sans text-xs text-ink-2 hover:text-ink">What dSolve read from your page</summary>
            <MathMarkdown className="mt-1.5 rounded-md border border-rule px-3 py-2 text-sm text-ink">{r.transcript}</MathMarkdown>
          </details>
        ) : null}
        <p className="font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">
          {attempt.credits ? `${attempt.credits} credit${attempt.credits === 1 ? "" : "s"}` : "not charged"}
        </p>
      </div>
    </article>
  );
}
