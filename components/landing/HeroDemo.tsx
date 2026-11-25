"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { MathInline, MathMarkdown } from "@/components/MathMarkdown";
import { Sketch, type SketchKind } from "./Sketch";

/**
 * The hero: one question going from photo to marked answer, in the app's own
 * vocabulary. The scanner reads it, the working writes itself down the spine,
 * and the red pen rings the answer. Switching subject replays it; it moves on
 * by itself until the visitor picks one.
 */

type Sample = {
  subject: string;
  level: string;
  question: string;
  steps: { title: string; body: string }[];
  answer: string;
  sketch: SketchKind;
};

const SAMPLES: Sample[] = [
  {
    subject: "Physics",
    level: "JEE Main",
    question: "A block is about to slide down a rough incline at $30^\\circ$. Find the coefficient of static friction.",
    steps: [
      { title: "Draw the forces", body: "Weight $mg$, normal $N$, friction $f$ up the slope." },
      { title: "Balance along and across the slope", body: "$f = mg\\sin\\theta$ and $N = mg\\cos\\theta$, with $f = \\mu N$." },
      { title: "Divide", body: "$\\mu = \\tan 30^\\circ$" },
    ],
    answer: "\\mu = \\tfrac{1}{\\sqrt{3}} \\approx 0.577",
    sketch: "incline",
  },
  {
    subject: "Maths",
    level: "Class 10",
    question: "Solve $x^2 - 5x + 6 = 0$.",
    steps: [
      { title: "Find two numbers", body: "They multiply to $6$ and add to $-5$: that is $-2$ and $-3$." },
      { title: "Factorise", body: "$(x - 2)(x - 3) = 0$" },
      { title: "Set each factor to zero", body: "$x - 2 = 0$ or $x - 3 = 0$" },
    ],
    answer: "x = 2 \\text{ or } x = 3",
    sketch: "parabola",
  },
  {
    subject: "Chemistry",
    level: "NEET",
    question: "How many moles are there in $4.4\\,\\text{g}$ of $\\text{CO}_2$?",
    steps: [
      { title: "Molar mass", body: "$M = 12 + 2(16) = 44\\ \\text{g mol}^{-1}$" },
      { title: "Use n = m / M", body: "$n = \\dfrac{4.4}{44}$" },
      { title: "Simplify", body: "$n = 0.1$" },
    ],
    answer: "n = 0.1\\ \\text{mol}",
    sketch: "molecule",
  },
];

const AUTO_MS = 9000;
const d = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

export function HeroDemo() {
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n + 1) % SAMPLES.length), AUTO_MS);
    return () => clearInterval(id);
  }, [auto]);

  const s = SAMPLES[i];

  return (
    <div className="relative">
      <div role="tablist" aria-label="Example subject" className="mb-3 flex gap-1.5">
        {SAMPLES.map((x, n) => (
          <button
            key={x.subject}
            type="button"
            role="tab"
            aria-selected={n === i}
            onClick={() => {
              setAuto(false);
              setI(n);
            }}
            className={`rounded-full border px-3 py-1 font-sans text-sm transition-colors ${
              n === i ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-work hover:text-work"
            }`}
          >
            {x.subject}
          </button>
        ))}
      </div>

      {/* Remounting on the key replays every animation below. */}
      <div key={i} className="rounded-xl border border-rule bg-card p-4 shadow-[0_18px_40px_-28px_rgba(22,27,46,0.45)] sm:p-5">
        {/* The photographed question, on rough-work paper. */}
        <div className="graph-paper relative -mx-1 -mt-1 overflow-hidden rounded-lg border border-rule px-4 py-3.5">
          <div className="-rotate-[0.8deg] rounded-sm bg-card/90 px-3 py-2 shadow-sm">
            <MathMarkdown className="text-[0.95rem] text-ink">{s.question}</MathMarkdown>
          </div>
          <div
            aria-hidden
            className="scan-line pointer-events-none absolute opacity-0 inset-x-0 top-0 h-[10%] border-b-2 border-work bg-gradient-to-b from-transparent to-work-soft"
            style={d(0.2)}
          />
        </div>

        <div className="rise-d mt-3 flex flex-wrap items-center gap-2" style={d(1.3)}>
          <span className="rounded-full border border-rule px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">
            {s.subject}
          </span>
          <span className="rounded-full border border-rule px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">
            {s.level}
          </span>
          <span className="font-sans text-xs text-ink-2">Read it. Writing the steps.</span>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_9.5rem]">
          <div className="relative">
            <div aria-hidden className="absolute bottom-2 left-[0.9rem] top-3 w-px origin-top bg-rule rise-d" style={d(1.5)} />
            <ol className="relative">
              {s.steps.map((st, n) => (
                <li key={n} className="rise-d relative pb-4 pl-10 last:pb-0" style={d(1.7 + n * 0.55)}>
                  <span className="absolute left-0 top-0 grid h-7 w-7 place-items-center rounded-full border border-rule bg-card font-mono text-[0.7rem] text-ink-2">
                    {n + 1}
                  </span>
                  <p className="pt-1 font-sans text-sm font-semibold text-ink">{st.title}</p>
                  <MathMarkdown className="mt-0.5 text-[0.92rem] text-ink">{st.body}</MathMarkdown>
                </li>
              ))}
            </ol>
          </div>
          <div className="self-center rounded-lg border border-dashed border-rule p-2">
            <Sketch kind={s.sketch} delay={1.9} />
          </div>
        </div>

        {/* The answer, then the red pen. */}
        <div className="rise-d relative mt-4" style={d(3.5)}>
          <div className="rounded-lg border-2 border-mark bg-mark-soft px-4 py-3">
            <p className="eyebrow mb-0.5">Answer</p>
            <MathInline className="text-lg text-ink">{s.answer}</MathInline>
          </div>
          <svg aria-hidden viewBox="0 0 40 30" className="absolute -right-2 -top-5 h-12 w-14 overflow-visible">
            <path
              d="M4 16 L14 26 L37 2"
              pathLength={1}
              className="pen"
              style={{ ...d(4.1), "--pen-dur": "0.45s" } as CSSProperties}
              fill="none"
              stroke="var(--mark)"
              strokeWidth={3.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
