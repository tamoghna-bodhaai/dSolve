"use client";

import type { CheckResult, SolveMeta } from "@/lib/events";
import type { Classification } from "@/lib/schemas";
import { ClassificationChip } from "./ClassificationChip";
import { MathInline, MathMarkdown } from "./MathMarkdown";
import { StepCard } from "./StepCard";

/** Steps arrive partially written; render only what is usable. */
interface LooseStep {
  title?: string;
  body?: string;
  visual?: unknown;
  diagramPending?: boolean;
}

export interface SolutionDraft {
  restatement?: string;
  given?: string[];
  find?: string;
  approach?: string;
  steps?: unknown[];
  finalAnswer?: string;
  answerChoice?: string | null;
  checks?: string[];
  pitfalls?: string[];
  concepts?: { name?: string; statement?: string }[];
}

export function SolutionView({
  classification,
  tier,
  draft,
  streaming,
  meta,
  check: liveCheck,
  showMeta = false,
}: {
  classification: Classification | null;
  tier: SolveMeta["tier"];
  draft: SolutionDraft;
  streaming: boolean;
  meta: SolveMeta | null;
  /** The cross-check verdict while solving; afterwards it comes from `meta`. */
  check?: CheckResult | null;
  /**
   * The model, tier, latency and dollar cost line. For the admin inspector
   * and dev pages only: to a student it is noise, and the cost invites the
   * wrong question.
   */
  showMeta?: boolean;
}) {
  const check = liveCheck ?? meta?.check ?? null;
  const steps = (draft.steps ?? []) as LooseStep[];
  const given = draft.given ?? [];

  return (
    <article className="flex flex-col gap-6">
      {classification ? (
        <ClassificationChip classification={classification} tier={tier} />
      ) : null}

      {/* The question as the solver understood it. Shown first so a misreading
          is caught before the student trusts the working. */}
      {draft.restatement || given.length > 0 || draft.find ? (
        <section className="rise rounded-lg border border-rule bg-card p-4">
          <h2 className="eyebrow mb-2">The question</h2>
          {draft.restatement ? (
            <MathMarkdown className="text-ink">{draft.restatement}</MathMarkdown>
          ) : null}

          {given.length > 0 || draft.find ? (
            <dl className="mt-3 grid gap-x-4 gap-y-1.5 border-t border-rule pt-3 sm:grid-cols-[auto_1fr]">
              {given.length > 0 ? (
                <>
                  <dt className="eyebrow pt-0.5">Given</dt>
                  <dd className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                    {given.map((g, i) => (
                      <MathInline key={i}>{g}</MathInline>
                    ))}
                  </dd>
                </>
              ) : null}
              {draft.find ? (
                <>
                  <dt className="eyebrow pt-0.5">Find</dt>
                  <dd className="text-sm">
                    <MathInline>{draft.find}</MathInline>
                  </dd>
                </>
              ) : null}
            </dl>
          ) : null}
        </section>
      ) : null}

      {draft.approach ? (
        <section className="rise border-l-2 border-work bg-work-soft px-4 py-3">
          <h2 className="eyebrow mb-1.5">Approach</h2>
          <MathMarkdown className="text-ink">{draft.approach}</MathMarkdown>
        </section>
      ) : null}

      {steps.length > 0 ? (
        <section>
          <h2 className="eyebrow mb-4">Working</h2>
          <div className="relative">
            {/* The derivation spine: one continuous rule behind every step
                number, ending where the answer begins. */}
            <span
              aria-hidden
              className="absolute bottom-0 left-4 top-4 w-px bg-rule"
            />
            <ol className="relative">
              {steps.map((s, i) =>
                s?.title ? (
                  <StepCard
                    key={i}
                    index={i + 1}
                    title={s.title}
                    body={s.body ?? ""}
                    visual={s.visual}
                    diagramPending={s.diagramPending}
                    streaming={streaming && i === steps.length - 1}
                  />
                ) : null,
              )}
            </ol>
          </div>
        </section>
      ) : null}

      {draft.finalAnswer ? (
        <section className="rise">
          <h2 className="eyebrow mb-2">Answer</h2>
          {/* Boxed in red, as a marked answer sheet would be. */}
          <div className="scroll-x rounded-lg border-2 border-mark bg-mark-soft px-4 py-3">
            <div className="flex flex-wrap items-baseline gap-3">
              {draft.answerChoice ? (
                <span className="rounded bg-mark px-2 py-0.5 font-mono text-sm font-medium text-on-mark">
                  {draft.answerChoice}
                </span>
              ) : null}
              <span className="text-lg text-ink">
                <MathInline>{draft.finalAnswer}</MathInline>
              </span>
            </div>
          </div>
          {check && check.status !== "skipped" ? (
            <p
              className={`mt-2 font-sans text-xs ${
                check.status === "disagreed" ? "text-mark" : "text-ink-2"
              }`}
            >
              {check.status === "agreed"
                ? "✓ Confirmed: a second model reached the same answer on its own."
                : check.status === "resolved"
                  ? "Re-solved by a stronger model after a second model disagreed with the first answer."
                  : `Check this answer: ${check.note}`}
            </p>
          ) : null}
        </section>
      ) : null}

      {(draft.checks?.length ?? 0) > 0 || (draft.pitfalls?.length ?? 0) > 0 ? (
        <section className="rise grid gap-5 sm:grid-cols-2">
          {(draft.checks?.length ?? 0) > 0 ? (
            <div>
              <h2 className="eyebrow mb-2">Why this is right</h2>
              <ul className="flex flex-col gap-2">
                {draft.checks!.map((c, i) => (
                  <li key={i} className="flex gap-2 text-sm text-ink">
                    <span aria-hidden className="mt-px font-mono text-work">
                      ✓
                    </span>
                    <MathInline>{c}</MathInline>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {(draft.pitfalls?.length ?? 0) > 0 ? (
            <div>
              <h2 className="eyebrow mb-2">Where people slip</h2>
              <ul className="flex flex-col gap-2">
                {draft.pitfalls!.map((p, i) => (
                  <li key={i} className="flex gap-2 text-sm text-ink">
                    <span aria-hidden className="mt-px font-mono text-mark">
                      !
                    </span>
                    <MathInline>{p}</MathInline>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      {(draft.concepts?.filter((c) => c?.name).length ?? 0) > 0 ? (
        <section className="rise">
          <h2 className="eyebrow mb-2">Concepts used</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {draft.concepts!.filter((c) => c?.name).map((c, i) => (
              <li key={i} className="rounded-lg border border-rule bg-card px-3.5 py-2.5">
                <p className="font-sans text-sm font-semibold text-ink">{c.name}</p>
                {c.statement ? (
                  <div className="scroll-x mt-1 text-sm text-ink-2">
                    <MathInline>{c.statement}</MathInline>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {meta && showMeta ? (
        <footer className="border-t border-rule pt-3 font-mono text-[0.6875rem] leading-relaxed text-ink-2">
          <span>{meta.solverModel ?? meta.classifierModel}</span>
          {meta.tier ? <span> · {meta.tier} tier</span> : null}
          <span> · {(meta.totalMs / 1000).toFixed(1)}s</span>
          {meta.costUsd !== undefined ? (
            <span>
              {" "}
              · ${meta.costUsd.toFixed(4)}
              {meta.calls ? ` over ${meta.calls.length} calls` : ""}
            </span>
          ) : null}
          {meta.escalatedFrom ? (
            <span className="text-mark"> · replaced an answer from {meta.escalatedFrom}</span>
          ) : null}
          {meta.reason ? <div className="mt-0.5 opacity-70">routed: {meta.reason}</div> : null}
        </footer>
      ) : null}
    </article>
  );
}
