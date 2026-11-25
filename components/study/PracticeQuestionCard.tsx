"use client";

import { useState } from "react";
import {
  type Attempt,
  DIFFICULTY_LABEL,
  FORMAT_TAG,
  type PartialPracticeQuestion,
  type PracticeQuestion,
  hasTried,
  isDone,
  letterAt,
  markChoices,
  markNumber,
} from "@/lib/practice";
import { MathInline, MathMarkdown } from "../MathMarkdown";

const EMPTY: Attempt = { response: "", marking: null, hintShown: false, solutionShown: false, tries: 0 };

/**
 * One practice question: attempt it, get marked, get a hint, see the
 * working. While the set is still being written (`ready` false) the card
 * shows the question as it streams but takes no answers — the answer key is
 * written last, after the model's own working.
 *
 * Solutions stay locked (`solutionsUnlocked` false) until the student has
 * tried every question in the set, so the working can't be read first.
 */
export function PracticeQuestionCard({
  index,
  question: q,
  attempt = EMPTY,
  ready,
  solutionsUnlocked = true,
  hintsEnabled = true,
  onChange,
}: {
  index: number;
  question: PartialPracticeQuestion;
  attempt?: Attempt;
  ready: boolean;
  solutionsUnlocked?: boolean;
  hintsEnabled?: boolean;
  onChange: (a: Attempt) => void;
}) {
  const [numError, setNumError] = useState<string | null>(null);
  const format = q.format ?? "subjective";
  const isChoice = format === "mcq" || format === "multi";
  const isNumeric = format === "numerical" || format === "integer";
  const marking = attempt.marking;
  const locked = !ready || marking?.verdict === "correct" || attempt.solutionShown || !!attempt.selfMarked;
  const picked = Array.isArray(attempt.response) ? attempt.response : [];
  const typed = typeof attempt.response === "string" ? attempt.response : "";
  const full = q as PracticeQuestion;
  const keySet = new Set(ready ? (full.correctOptions ?? []) : []);
  // The key is shown only once the student is right or has given up — a wrong
  // try shows which pick was wrong, not which one was right.
  const reveal = marking?.verdict === "correct" || attempt.solutionShown;
  // The mistake behind a wrong single pick, when the writer named it. A
  // multi-correct pick mixes options, so no single trap explains it. Sets
  // saved before optionTraps existed simply have none.
  const trapNote =
    marking?.verdict === "wrong" && format === "mcq" && picked.length === 1
      ? (full.optionTraps?.[(full.options ?? []).findIndex((_, i) => letterAt(i) === picked[0])] ?? "").trim()
      : "";

  const update = (patch: Partial<Attempt>) => onChange({ ...attempt, ...patch });

  const pick = (letter: string) => {
    if (locked) return;
    // A fresh choice after a wrong answer starts the next try.
    const base = marking ? [] : picked;
    const next =
      format === "mcq"
        ? [letter]
        : base.includes(letter)
          ? base.filter((l) => l !== letter)
          : [...base, letter].sort();
    update({ response: next, marking: null });
  };

  const check = () => {
    if (!ready) return;
    if (isChoice) {
      if (!picked.length) return;
      update({ marking: markChoices(full, picked), tries: attempt.tries + 1 });
    } else if (isNumeric) {
      const m = markNumber(full, typed);
      if (!m) return setNumError("Enter a number, like 2.5, -3 or 1/4.");
      setNumError(null);
      update({ marking: m, tries: attempt.tries + 1 });
    }
  };

  const canCheck = ready && !locked && (isChoice ? picked.length > 0 && !marking : isNumeric ? typed.trim() !== "" && !marking : false);
  const done = isDone(attempt);

  const status: { icon: string; cls: string; label: string } | null =
    marking?.verdict === "correct" || attempt.selfMarked === "got-it"
      ? { icon: "✓", cls: "border-work bg-work text-paper", label: "Correct" }
      : marking?.verdict === "partial" && !attempt.solutionShown
        ? { icon: "½", cls: "border-work text-work", label: "Partly correct" }
        : attempt.selfMarked === "not-quite" || (marking?.verdict === "wrong" && attempt.solutionShown)
          ? { icon: "✗", cls: "border-mark bg-mark text-on-mark", label: "Not yet" }
          : attempt.solutionShown
            ? { icon: "◎", cls: "border-rule-strong text-ink-2", label: "Solution viewed" }
            : attempt.submitted
              ? { icon: "✎", cls: "border-rule-strong text-ink-2", label: "Submitted" }
              : null;

  return (
    <article
      className={`rise rounded-xl border bg-card transition-colors ${
        done ? "border-rule" : "border-rule-strong shadow-sm"
      }`}
      aria-label={`Practice question ${index + 1}`}
    >
      {/* header */}
      <header className="flex items-start justify-between gap-3 border-b border-rule px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
          <span className="font-mono text-xs font-semibold text-ink">Q{index + 1}</span>
          {q.format ? <Tag>{FORMAT_TAG[q.format]}</Tag> : null}
          {q.difficulty ? <Tag>{DIFFICULTY_LABEL[Math.round(q.difficulty)] ?? `Level ${q.difficulty}`}</Tag> : null}
          {q.concept ? <span className="truncate font-sans text-xs text-ink-2">{q.concept}</span> : null}
        </div>
        {status ? (
          <span
            title={status.label}
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-xs ${status.cls}`}
          >
            <span aria-hidden>{status.icon}</span>
            <span className="sr-only">{status.label}</span>
          </span>
        ) : !ready ? (
          <span className="eyebrow pulsing shrink-0">writing</span>
        ) : null}
      </header>

      <div className="px-4 py-4">
        {q.question ? (
          <MathMarkdown className="text-ink">{q.question}</MathMarkdown>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="h-4 w-11/12 rounded bg-rule pulsing" />
            <div className="h-4 w-2/3 rounded bg-rule pulsing" />
          </div>
        )}

        {/* ---------------------------------------------------- answering */}
        {isChoice && (q.options?.length ?? 0) > 0 ? (
          <div className="mt-4">
            {format === "multi" ? (
              <p className="eyebrow mb-2">Select all that apply</p>
            ) : null}
            <div
              className="grid gap-2"
              role={format === "mcq" ? "radiogroup" : "group"}
              aria-label="Options"
            >
              {q.options!.map((opt, i) => {
                const letter = letterAt(i);
                const chosen = picked.includes(letter);
                const isKey = keySet.has(letter);
                const showKey = !!reveal && isKey;
                const wrongPick = !!marking && chosen && !isKey;
                return (
                  <button
                    key={i}
                    type="button"
                    role={format === "mcq" ? "radio" : "checkbox"}
                    aria-checked={chosen}
                    disabled={locked && !showKey && !wrongPick && !chosen}
                    onClick={() => pick(letter)}
                    className={`group flex min-h-12 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                      showKey
                        ? "border-work bg-work-soft"
                        : wrongPick
                          ? "border-mark bg-mark-soft"
                          : chosen
                            ? "border-ink bg-paper"
                            : "border-rule hover:border-rule-strong hover:bg-paper"
                    } ${locked ? "cursor-default" : "cursor-pointer"} disabled:opacity-60`}
                  >
                    <span
                      className={`grid h-7 w-7 shrink-0 place-items-center font-mono text-xs font-semibold transition-colors ${
                        format === "mcq" ? "rounded-full" : "rounded-md"
                      } ${
                        showKey
                          ? "bg-work text-paper"
                          : wrongPick
                            ? "bg-mark text-on-mark"
                            : chosen
                              ? "bg-ink text-paper"
                              : "border border-rule-strong text-ink-2"
                      }`}
                    >
                      {showKey ? "✓" : wrongPick ? "✗" : letter}
                    </span>
                    <span className="min-w-0 flex-1 text-[0.95rem] text-ink">
                      <MathInline>{opt}</MathInline>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {isNumeric && ready ? (
          <div className="mt-4">
            <label htmlFor={`pq-${index}`} className="eyebrow mb-1.5 block">
              {format === "integer" ? "Your answer (whole number)" : "Your answer"}
            </label>
            <div
              className={`flex max-w-xs items-center rounded-lg border bg-paper transition-colors focus-within:border-work ${
                marking?.verdict === "correct" ? "border-work" : marking ? "border-mark" : "border-rule-strong"
              }`}
            >
              <input
                id={`pq-${index}`}
                value={typed}
                disabled={locked}
                onChange={(e) => {
                  setNumError(null);
                  update({ response: e.target.value, marking: null });
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") check();
                }}
                inputMode={format === "integer" ? "numeric" : "decimal"}
                autoComplete="off"
                placeholder={format === "integer" ? "e.g. 4" : "e.g. 2.45"}
                className="h-11 min-w-0 flex-1 bg-transparent px-3 font-mono text-base text-ink outline-none disabled:opacity-70"
              />
              {q.unit ? <span className="pr-3 font-mono text-sm text-ink-2">{q.unit}</span> : null}
            </div>
            {numError ? <p className="mt-1.5 font-sans text-xs text-mark">{numError}</p> : null}
          </div>
        ) : null}

        {format === "subjective" && ready && !attempt.solutionShown ? (
          <div className="mt-4">
            <label htmlFor={`pq-${index}`} className="eyebrow mb-1.5 block">
              Your working
            </label>
            <textarea
              id={`pq-${index}`}
              value={typed}
              disabled={attempt.submitted}
              onChange={(e) => update({ response: e.target.value })}
              rows={3}
              placeholder="Write your approach and answer, then submit it."
              className="w-full resize-y rounded-lg border border-rule-strong bg-paper px-3 py-2 font-sans text-sm text-ink outline-none focus:border-work disabled:opacity-70"
            />
          </div>
        ) : null}

        {/* ----------------------------------------------------- feedback */}
        {marking ? (
          <div
            role="status"
            className={`rise mt-4 flex items-start gap-2 rounded-lg px-3 py-2.5 font-sans text-sm ${
              marking.verdict === "correct"
                ? "bg-work-soft text-ink"
                : marking.verdict === "partial"
                  ? "border border-work/40 text-ink"
                  : "bg-mark-soft text-ink"
            }`}
          >
            <span
              aria-hidden
              className={`font-mono font-semibold ${marking.verdict === "wrong" ? "text-mark" : "text-work"}`}
            >
              {marking.verdict === "correct" ? "✓" : marking.verdict === "partial" ? "½" : "✗"}
            </span>
            <span>
              {marking.verdict === "correct" && attempt.tries > 1
                ? `Correct on try ${attempt.tries}.`
                : marking.verdict === "wrong" && !attempt.solutionShown
                  ? trapNote
                    ? (
                        <>
                          <MathInline>{trapNote}</MathInline>{" "}
                          {solutionsUnlocked ? "Have another go, or see the solution." : "Have another go or take a hint."}
                        </>
                      )
                    : solutionsUnlocked
                    ? "Not quite. Have another go, take a hint, or see the solution."
                    : "Not quite. Have another go or take a hint — solutions unlock once you've tried every question."
                  : marking.note}
            </span>
          </div>
        ) : null}

        {hintsEnabled && attempt.hintShown && q.hint ? (
          <div className="rise mt-4 rounded-lg border-l-2 border-work bg-work-soft px-3 py-2.5">
            <p className="eyebrow mb-1 !text-work">Hint</p>
            <MathMarkdown className="text-sm text-ink">{q.hint}</MathMarkdown>
          </div>
        ) : null}

        {/* ------------------------------------------------------ actions */}
        {ready ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {(isChoice || isNumeric) && !locked ? (
              marking && marking.verdict !== "correct" ? (
                <PrimaryButton
                  onClick={() => {
                    setNumError(null);
                    update({ response: isChoice ? [] : "", marking: null });
                  }}
                >
                  Try again
                </PrimaryButton>
              ) : (
                <PrimaryButton onClick={check} disabled={!canCheck}>
                  Check answer
                </PrimaryButton>
              )
            ) : null}

            {format === "subjective" && !attempt.submitted && !attempt.solutionShown ? (
              <PrimaryButton
                onClick={() => update({ submitted: true, tries: attempt.tries + 1 })}
                disabled={!typed.trim()}
              >
                Submit answer
              </PrimaryButton>
            ) : null}

            {format === "subjective" && attempt.submitted && !attempt.solutionShown ? (
              <PrimaryButton onClick={() => update({ solutionShown: true })} disabled={!solutionsUnlocked}>
                Show solution &amp; mark
              </PrimaryButton>
            ) : null}

            {hintsEnabled && q.hint && !attempt.solutionShown ? (
              <GhostButton onClick={() => update({ hintShown: !attempt.hintShown })} pressed={attempt.hintShown}>
                {attempt.hintShown ? "Hide hint" : "Hint"}
              </GhostButton>
            ) : null}

            {!attempt.solutionShown && format !== "subjective" ? (
              <GhostButton onClick={() => update({ solutionShown: true })} disabled={!solutionsUnlocked}>
                {marking?.verdict === "correct" ? "See full working" : "Show solution"}
              </GhostButton>
            ) : null}
          </div>
        ) : null}

        {ready && !solutionsUnlocked && !attempt.solutionShown ? (
          <p className="mt-2 font-sans text-xs text-ink-2">
            <span aria-hidden>🔒 </span>
            {hasTried(attempt)
              ? "Submitted. The solution unlocks once you've tried every question in the set."
              : format === "subjective"
                ? "Submit your answer. Solutions unlock once every question is tried."
                : "Check an answer. Solutions unlock once every question is tried."}
          </p>
        ) : null}

        {/* ----------------------------------------------- self-marking */}
        {format === "subjective" && attempt.solutionShown && ready ? (
          <div className="mt-4 rounded-lg border border-rule bg-paper px-3 py-3">
            <p className="font-sans text-sm text-ink">
              {attempt.selfMarked ? "Marked. " : "Compare with the solution below. "}
              <span className="text-ink-2">Did you get it?</span>
            </p>
            <div className="mt-2 flex gap-2">
              <SelfMark active={attempt.selfMarked === "got-it"} onClick={() => update({ selfMarked: "got-it" })} tone="work">
                ✓ Got it
              </SelfMark>
              <SelfMark
                active={attempt.selfMarked === "not-quite"}
                onClick={() => update({ selfMarked: "not-quite" })}
                tone="mark"
              >
                ✗ Not quite
              </SelfMark>
            </div>
          </div>
        ) : null}
      </div>

      {/* ----------------------------------------------------- solution */}
      {attempt.solutionShown && ready ? <Worked q={full} /> : null}
    </article>
  );
}

function Worked({ q }: { q: PracticeQuestion }) {
  return (
    <section className="rise border-t border-rule bg-paper/60 px-4 py-4">
      <h4 className="eyebrow mb-3">Solution</h4>
      <div className="relative">
        <span aria-hidden className="absolute bottom-2 left-3 top-3 w-px bg-rule" />
        <ol className="relative flex flex-col gap-4">
          {q.steps.map((s, i) => (
            <li key={i} className="relative pl-9">
              <span
                aria-hidden
                className="absolute left-0 top-0 grid h-6 w-6 place-items-center rounded-full border border-rule bg-card font-mono text-[0.65rem] text-ink-2"
              >
                {i + 1}
              </span>
              <p className="pt-0.5 font-sans text-sm font-semibold text-ink">{s.title}</p>
              {s.body ? <MathMarkdown className="mt-1 text-[0.95rem] text-ink">{s.body}</MathMarkdown> : null}
            </li>
          ))}
        </ol>
      </div>
      <div className="scroll-x mt-4 rounded-lg border-2 border-mark bg-mark-soft px-3 py-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="eyebrow">Answer</span>
          {q.correctOptions.length ? (
            <span className="rounded bg-mark px-1.5 py-0.5 font-mono text-xs font-medium text-on-mark">
              {q.correctOptions.join(", ")}
            </span>
          ) : null}
          <span className="text-ink">
            <MathInline>{q.finalAnswer}</MathInline>
          </span>
        </div>
      </div>
    </section>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full border border-rule px-2 py-0.5 font-sans text-[0.7rem] font-medium text-ink-2">
      {children}
    </span>
  );
}

function PrimaryButton({ children, onClick, disabled }: { children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="h-10 rounded-lg bg-ink px-4 font-sans text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-35"
    >
      {children}
    </button>
  );
}

function GhostButton({
  children,
  onClick,
  disabled,
  pressed,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      title={disabled ? "Try every question in the set to unlock solutions" : undefined}
      className={`h-10 rounded-lg border px-3.5 font-sans text-sm font-medium transition-colors enabled:hover:border-work enabled:hover:text-work disabled:cursor-not-allowed disabled:opacity-40 ${
        pressed ? "border-work text-work" : "border-rule text-ink-2"
      }`}
    >
      {children}
    </button>
  );
}

function SelfMark({
  children,
  onClick,
  active,
  tone,
}: {
  children: React.ReactNode;
  onClick: () => void;
  active: boolean;
  tone: "work" | "mark";
}) {
  const on = tone === "work" ? "border-work bg-work text-paper" : "border-mark bg-mark text-on-mark";
  const off = tone === "work" ? "hover:border-work hover:text-work" : "hover:border-mark hover:text-mark";
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`h-9 rounded-lg border px-3.5 font-sans text-sm font-medium transition-colors ${
        active ? on : `border-rule text-ink ${off}`
      }`}
    >
      {children}
    </button>
  );
}
