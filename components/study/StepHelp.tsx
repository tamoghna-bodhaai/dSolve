"use client";

import { useState } from "react";
import { MathMarkdown } from "../MathMarkdown";
import { type Depth, useStudy } from "./StudyContext";

/**
 * The doubt row under a step: "Explain simpler", "Go deeper", "Ask about
 * this". Renders nothing outside a finished solution.
 *
 * The explanation opens in place, beneath the step it explains, because
 * that is where the student's eyes already are. Both depths are cached, so
 * switching between them is instant once each has been asked for once.
 */
export function StepHelp({ index, title }: { index: number; title: string }) {
  const study = useStudy();
  const [open, setOpen] = useState<Depth | null>(null);
  if (!study) return null;

  const current = open ? study.explanations[`${index}:${open}`] : undefined;

  const show = (depth: Depth) => {
    if (open === depth) return setOpen(null);
    setOpen(depth);
    study.explain(index, depth);
  };

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Help with step ${index + 1}`}>
        <HelpChip active={open === "simpler"} onClick={() => show("simpler")} icon="?">
          Explain simpler
        </HelpChip>
        <HelpChip active={open === "deeper"} onClick={() => show("deeper")} icon="↓">
          Go deeper
        </HelpChip>
        <HelpChip
          onClick={() => study.askAbout(`In step ${index + 1} (“${title}”), `)}
          icon="…"
        >
          Ask about this
        </HelpChip>
      </div>

      {open && current ? (
        <div
          className="rise mt-3 rounded-lg border border-work/30 bg-work-soft px-4 py-3"
          aria-live="polite"
          aria-busy={current.status === "streaming"}
        >
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <span className="eyebrow !text-work">
              {open === "simpler" ? "In simpler words" : "Going deeper"} · step {index + 1}
            </span>
            <button
              type="button"
              onClick={() => setOpen(null)}
              className="-mr-1 grid h-7 w-7 place-items-center rounded-md font-sans text-sm text-ink-2 hover:bg-card hover:text-ink"
              aria-label="Close explanation"
            >
              ✕
            </button>
          </div>

          {current.text ? (
            <MathMarkdown className="text-[0.95rem] text-ink">{current.text}</MathMarkdown>
          ) : current.status === "streaming" ? (
            <p className="eyebrow pulsing py-1">Thinking about step {index + 1}</p>
          ) : null}

          {current.status === "error" ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <p role="alert" className="font-sans text-sm text-mark">
                {current.error}
              </p>
              <button
                type="button"
                onClick={() => study.explain(index, open)}
                className="font-sans text-sm font-medium text-work hover:underline"
              >
                Try again
              </button>
            </div>
          ) : null}

          {current.status === "done" ? (
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-work/20 pt-2.5">
              <button
                type="button"
                onClick={() => show(open === "simpler" ? "deeper" : "simpler")}
                className="font-sans text-xs font-medium text-work hover:underline"
              >
                {open === "simpler" ? "Got it — go deeper" : "Too much — explain simpler"}
              </button>
              <button
                type="button"
                onClick={() => study.askAbout(`In step ${index + 1} (“${title}”), `)}
                className="font-sans text-xs font-medium text-work hover:underline"
              >
                Still stuck? Ask a doubt
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function HelpChip({
  children,
  onClick,
  active = false,
  icon,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active?: boolean;
  icon: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 font-sans text-xs font-medium transition-colors ${
        active
          ? "border-work bg-work text-paper"
          : "border-rule bg-card text-ink-2 hover:border-work hover:text-work"
      }`}
    >
      <span aria-hidden className="font-mono text-[0.7rem]">
        {icon}
      </span>
      {children}
    </button>
  );
}
