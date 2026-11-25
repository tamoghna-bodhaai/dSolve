"use client";

import { type CSSProperties, useEffect, useState } from "react";
import { MathInline } from "@/components/MathMarkdown";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Sketch, type SketchKind } from "./Sketch";

/**
 * The small hands-on pieces down the landing page's spine. Every one of them
 * moves only when the visitor does something, except the instruction box,
 * which types out examples because an empty box explains nothing.
 */

const d = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;
const chip =
  "rounded-full border border-rule px-3 py-1 font-sans text-sm text-ink-2 transition-colors hover:border-work hover:text-work";
const card = "rounded-xl border border-rule bg-card p-4 sm:p-5";

/* ── 1. instructions ─────────────────────────────────────────────────────── */

const INSTRUCTIONS = [
  "Only Q3, Q5 and Q7",
  "Just part (b)",
  "Explain in Hinglish",
  "Use the energy method",
  "Skip the MCQs",
];

export function InstructionDemo() {
  const [n, setN] = useState(0);
  const [len, setLen] = useState(0);
  const text = INSTRUCTIONS[n];

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const done = len >= text.length;
    if (reduced) {
      // No typing: show each example whole, then move on.
      const id = setTimeout(
        () => {
          if (!done) setLen(text.length);
          else {
            setLen(0);
            setN((x) => (x + 1) % INSTRUCTIONS.length);
          }
        },
        done ? 2600 : 0,
      );
      return () => clearTimeout(id);
    }
    const id = setTimeout(
      () => {
        if (!done) setLen(len + 1);
        else {
          setLen(0);
          setN((x) => (x + 1) % INSTRUCTIONS.length);
        }
      },
      done ? 1800 : 55 + Math.random() * 60,
    );
    return () => clearTimeout(id);
  }, [len, text]);

  return (
    <div className={card}>
      <div className="graph-paper flex h-24 items-end rounded-lg border border-rule p-2">
        <span className="rounded bg-card px-2 py-1 font-serif text-sm text-ink-2 shadow-sm">photo_of_worksheet.jpg</span>
      </div>
      <label className="mt-3 block font-sans text-xs text-ink-2" htmlFor="instruction-demo">
        Tell dSolve what to do (optional)
      </label>
      <div
        id="instruction-demo"
        className="mt-1 flex min-h-10 items-center rounded-md border border-work bg-card px-3 font-sans text-[0.95rem] text-ink"
      >
        <span>{text.slice(0, len)}</span>
        <span aria-hidden className="caret ml-px inline-block h-5 w-px bg-work" />
      </div>
    </div>
  );
}

/* ── 2. fix what it read ─────────────────────────────────────────────────── */

export function MisreadDemo() {
  const [fixed, setFixed] = useState(false);
  return (
    <div className={card}>
      <p className="eyebrow mb-2">What dSolve read</p>
      <p className="font-serif text-lg text-ink">
        Solve{" "}
        <MathInline>{"$x^2 - 5x +$"}</MathInline>{" "}
        <button
          type="button"
          onClick={() => setFixed((f) => !f)}
          aria-label={fixed ? "Undo the correction" : "Correct the misread 8 to a 6"}
          className={`relative rounded px-1 font-serif italic transition-colors ${
            fixed ? "bg-work-soft text-work" : "bg-mark-soft text-mark"
          }`}
        >
          {fixed ? "6" : "8"}
          {!fixed ? (
            <svg aria-hidden viewBox="0 0 30 10" className="absolute -bottom-1.5 left-0 h-2 w-full overflow-visible">
              <path d="M1 6 Q5 2 9 6 T17 6 T25 6 T29 5" fill="none" stroke="var(--mark)" strokeWidth={1.4} />
            </svg>
          ) : null}
        </button>{" "}
        <MathInline>{"$= 0$"}</MathInline>
      </p>
      <p key={String(fixed)} className="rise mt-3 font-sans text-sm text-ink-2">
        {fixed ? (
          <>
            <span className="text-work">Fixed.</span> Solving again from your text, which now counts for more than the photo.
          </>
        ) : (
          <>Smudged photo? Tap the wrong number to correct it.</>
        )}
      </p>
    </div>
  );
}

/* ── 3. diagrams ─────────────────────────────────────────────────────────── */

const DIAGRAMS: { kind: SketchKind; name: string }[] = [
  { kind: "incline", name: "Free-body" },
  { kind: "parabola", name: "Graphs" },
  { kind: "circuit", name: "Circuits" },
  { kind: "ray", name: "Ray optics" },
  { kind: "molecule", name: "Structures" },
];

export function DiagramDemo() {
  const [k, setK] = useState<SketchKind>("incline");
  return (
    <div className={card}>
      <div className="flex flex-wrap gap-1.5">
        {DIAGRAMS.map((x) => (
          <button
            key={x.kind}
            type="button"
            aria-pressed={k === x.kind}
            onClick={() => setK(x.kind)}
            className={k === x.kind ? `${chip} border-work bg-work-soft text-work` : chip}
          >
            {x.name}
          </button>
        ))}
      </div>
      <div className="mt-4 rounded-lg border border-rule px-6 py-3">
        <Sketch key={k} kind={k} className="mx-auto max-w-[320px]" />
      </div>
      <p className="mt-3 font-sans text-xs text-ink-2">
        Also geometry, flowcharts, number lines, energy levels and tables.
      </p>
    </div>
  );
}

/* ── 4. doubts on a step ─────────────────────────────────────────────────── */

const DOUBTS = [
  {
    ask: "Explain it more simply",
    reply:
      "Gravity pulls the block straight down. Split that pull into a part along the slope, $mg\\sin\\theta$, and a part into the slope, $mg\\cos\\theta$. Friction only has to fight the first part.",
  },
  {
    ask: "Why sin and not cos?",
    reply:
      "The angle between the weight and the line *into* the slope is $\\theta$, so the component into the slope is $mg\\cos\\theta$. What is left over, along the slope, is $mg\\sin\\theta$.",
  },
  {
    ask: "What if it were sliding?",
    reply:
      "Then you would use kinetic friction, $\\mu_k$, and the forces would no longer balance: $ma = mg\\sin\\theta - \\mu_k mg\\cos\\theta$.",
  },
];

export function DoubtDemo() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className={card}>
      <div className="flex gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-rule font-mono text-[0.7rem] text-ink-2">2</span>
        <div className="min-w-0">
          <p className="pt-1 font-sans text-sm font-semibold text-ink">Balance along the slope</p>
          <p className="mt-0.5 font-serif text-[0.95rem] text-ink">
            <MathInline>{"$f = mg\\sin\\theta,\\quad N = mg\\cos\\theta$"}</MathInline>
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {DOUBTS.map((x, n) => (
          <button
            key={x.ask}
            type="button"
            aria-expanded={open === n}
            onClick={() => setOpen(open === n ? null : n)}
            className={open === n ? `${chip} border-work bg-work-soft text-work` : chip}
          >
            {x.ask}
          </button>
        ))}
      </div>
      {open !== null ? (
        <div key={open} className="rise mt-3 border-l-2 border-work bg-work-soft px-3 py-2.5 font-serif text-[0.95rem] leading-relaxed text-ink">
          <ReplyText src={DOUBTS[open].reply} />
        </div>
      ) : (
        <p className="mt-3 font-sans text-xs text-ink-2">Pick a question to see the reply.</p>
      )}
    </div>
  );
}

/** Splits prose on `$…$` so inline maths renders without a block wrapper. */
function ReplyText({ src }: { src: string }) {
  return (
    <>
      {src.split(/(\$[^$]+\$)/g).map((part, i) =>
        part.startsWith("$") ? (
          <MathInline key={i}>{part}</MathInline>
        ) : (
          <span key={i}>{part.split(/\*([^*]+)\*/g).map((t, j) => (j % 2 ? <em key={j}>{t}</em> : t))}</span>
        ),
      )}
    </>
  );
}

/* ── 5. practice ─────────────────────────────────────────────────────────── */

const OPTIONS = ["$5\\ \\text{m/s}^2$", "$8.66\\ \\text{m/s}^2$", "$10\\ \\text{m/s}^2$", "$2.5\\ \\text{m/s}^2$"];
const CORRECT = 0;

export function PracticeDemo() {
  const [picked, setPicked] = useState<number | null>(null);
  const done = picked !== null;

  return (
    <div className={card}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full border border-rule px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">Q1 of 3</span>
        <span className="rounded-full border border-rule px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">Single correct</span>
        <span className="rounded-full border border-rule px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">Difficulty 2</span>
      </div>
      <p className="mt-3 font-serif text-[1rem] leading-relaxed text-ink">
        A block slides down a smooth <MathInline>{"$30^\\circ$"}</MathInline> incline. Taking{" "}
        <MathInline>{"$g = 10\\ \\text{m/s}^2$"}</MathInline>, its acceleration is
      </p>
      <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {OPTIONS.map((o, n) => {
          const right = done && n === CORRECT;
          const wrong = done && n === picked && n !== CORRECT;
          return (
            <li key={n}>
              <button
                type="button"
                disabled={done}
                onClick={() => setPicked(n)}
                className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                  right
                    ? "border-work bg-work-soft"
                    : wrong
                      ? "border-mark bg-mark-soft"
                      : "border-rule hover:border-work disabled:opacity-60"
                }`}
              >
                <span className={`font-mono text-xs ${right ? "text-work" : wrong ? "text-mark" : "text-ink-2"}`}>
                  {right ? "✓" : wrong ? "✗" : String.fromCharCode(65 + n)}
                </span>
                <MathInline className="text-ink">{o}</MathInline>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex min-h-8 flex-wrap items-center justify-between gap-2">
        {done ? (
          <>
            <p className="rise font-serif text-[0.95rem] text-ink">
              {picked === CORRECT ? "Right. " : "Not quite. "}
              <MathInline>{"$a = g\\sin\\theta = 10 \\times \\tfrac12 = 5\\ \\text{m/s}^2$"}</MathInline>
            </p>
            <button type="button" onClick={() => setPicked(null)} className="font-sans text-sm font-medium text-work hover:underline">
              Try again
            </button>
          </>
        ) : (
          <p className="font-sans text-xs text-ink-2">Pick an answer. It&apos;s marked straight away.</p>
        )}
      </div>
    </div>
  );
}

/* ── 6. try it first ─────────────────────────────────────────────────────── */

export function AttemptDemo() {
  const [fixed, setFixed] = useState(false);
  const line = "font-serif text-[1.02rem] italic text-work";

  return (
    <div className={`${card} relative`}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-sans text-sm font-semibold text-ink">Your working</span>
        <span
          key={String(fixed)}
          className={`rise rounded-full border px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider ${
            fixed ? "border-work bg-work-soft text-work" : "border-mark text-mark"
          }`}
        >
          {fixed ? "Unlocked" : "Locked"}
        </span>
      </div>

      {/* Ruled like a notebook page, with a margin for the red pen. */}
      <div
        className="mt-3 grid grid-cols-[1fr_auto] gap-x-3 rounded-lg border border-rule px-3 py-2"
        style={{ backgroundImage: "linear-gradient(var(--rule) 1px, transparent 1px)", backgroundSize: "100% 2.25rem", backgroundPosition: "0 2.2rem" }}
      >
        <p className={`${line} leading-[2.25rem]`}>
          Simplify <MathInline>{"$(k-1)(k+2) - k^2$"}</MathInline>
        </p>
        <span />
        <p className={`${line} relative leading-[2.25rem]`}>
          <MathInline>{"$(k-1)(k+2) = $"}</MathInline>{" "}
          <span className="relative inline-block">
            {fixed ? (
              <span key="ok" className="rise inline-block">
                <MathInline>{"$k^2 + k - 2$"}</MathInline>
              </span>
            ) : (
              <>
                <MathInline>{"$k^2 - k - 2$"}</MathInline>
                <svg aria-hidden viewBox="0 0 100 10" preserveAspectRatio="none" className="absolute -bottom-0.5 left-0 h-2 w-full">
                  <path d="M2 5 Q50 9 98 4" pathLength={1} className="pen" fill="none" stroke="var(--mark)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
                </svg>
              </>
            )}
          </span>
        </p>
        <span className="self-center font-sans text-xs text-mark">{fixed ? "" : "check this sign"}</span>
      </div>

      <div key={`fb-${fixed}`} className="rise mt-3 font-sans text-sm text-ink">
        {fixed ? (
          <p>
            <span className="text-work">That line is right now.</span> The full solution opens, with this step linked to where it is
            done properly.
          </p>
        ) : (
          <p>
            <span className="text-ink-2">Good start:</span> multiplying out term by term is the right move.{" "}
            <span className="text-ink-2">Next:</span> check the sign of the middle term.
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-rule pt-3">
        <button
          type="button"
          onClick={() => setFixed((f) => !f)}
          className="rounded-md bg-ink px-3 py-1.5 font-sans text-sm font-medium text-paper hover:opacity-90"
        >
          {fixed ? "Show the mistake again" : "Fix that line"}
        </button>
        <span className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm text-ink-2">Give me a hint</span>
        <span className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm text-ink-2">I&apos;m stuck</span>
      </div>

      {fixed ? (
        <svg aria-hidden viewBox="0 0 40 30" className="pointer-events-none absolute right-6 top-14 h-10 w-12 overflow-visible">
          <path
            d="M4 16 L14 26 L37 2"
            pathLength={1}
            className="pen"
            style={{ ...d(0.1), "--pen-dur": "0.45s" } as CSSProperties}
            fill="none"
            stroke="var(--mark)"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </div>
  );
}

/* ── 7. saved, and light or dark ─────────────────────────────────────────── */

const SAVED = [
  { t: "Coefficient of friction on an incline", s: "Physics", when: "today" },
  { t: "Roots of a quadratic by factorising", s: "Maths", when: "yesterday" },
  { t: "Moles in 4.4 g of carbon dioxide", s: "Chemistry", when: "Monday" },
];

export function SavedDemo() {
  return (
    <div className={card}>
      <ul className="divide-y divide-rule">
        {SAVED.map((x, n) => (
          <li key={n} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <span className="graph-paper h-10 w-12 shrink-0 rounded border border-rule" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-sans text-sm text-ink">{x.t}</p>
              <p className="font-sans text-xs text-ink-2">
                {x.s}, {x.when}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-rule pt-3">
        <p className="font-sans text-sm text-ink-2">Studying late? Switch the page to dark.</p>
        <ThemeToggle />
      </div>
    </div>
  );
}
