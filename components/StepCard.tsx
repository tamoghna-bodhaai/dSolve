"use client";

import { MathMarkdown } from "./MathMarkdown";
import { StepHelp } from "./study/StepHelp";
import { Visual } from "./visuals/Visual";

/**
 * One step on the derivation spine.
 *
 * The number is not ornament. Solution steps are a true sequence — step 3
 * cannot be read before step 2 — and the number is how a student points at
 * where a line came from.
 */
export function StepCard({
  index,
  title,
  body,
  visual,
  diagramPending = false,
  streaming = false,
}: {
  index: number;
  title: string;
  body: string;
  visual?: unknown;
  /** A diagram was requested for this step and is still being drawn. */
  diagramPending?: boolean;
  streaming?: boolean;
}) {
  return (
    <li id={`step-${index}`} className="rise relative scroll-mt-20 pl-11 pb-7 last:pb-0 target:[&>h3]:text-mark">
      <span
        aria-hidden
        className={`absolute left-0 top-0 grid h-8 w-8 place-items-center rounded-full border bg-paper font-mono text-xs ${
          streaming ? "border-work text-work" : "border-rule text-ink-2"
        }`}
      >
        {index}
      </span>

      <h3 className="pt-1.5 font-sans text-[0.95rem] font-semibold leading-snug text-ink">
        {title}
      </h3>

      {body ? <MathMarkdown className="mt-2 text-ink">{body}</MathMarkdown> : null}
      {visual ? (
        <Visual spec={visual} />
      ) : diagramPending ? (
        <div className="my-4 flex h-28 items-center justify-center rounded-lg border border-dashed border-rule">
          <span className="eyebrow pulsing">drawing diagram</span>
        </div>
      ) : null}
      {!streaming && title ? <StepHelp index={index - 1} title={title} /> : null}
    </li>
  );
}
