"use client";

import { useEffect, useRef, useState } from "react";
import { trackClient } from "@/lib/analytics-client";
import {
  type Attempt,
  DIFFICULTY_LABEL,
  FORMAT_HINT,
  FORMAT_LABEL,
  FORMAT_TAG,
  MAX_PRACTICE_COUNT,
  MIN_PRACTICE_COUNT,
  PRACTICE_COUNTS,
  PRACTICE_FORMATS,
  type PartialPracticeQuestion,
  type PracticeCount,
  type PracticeFormatChoice,
  type PracticeRequest,
  type SavedPracticeSet,
  clampCount,
  isDone,
  originalFormat,
  scoreOf,
  triedCount,
} from "@/lib/practice";
import { useAccount } from "@/lib/account";
import { postStudy } from "@/lib/study-events";
import { PracticeQuestionCard } from "./PracticeQuestionCard";
import { useStudy } from "./StudyContext";

/**
 * "Practise similar".
 *
 * Three choices — difficulty, format, how many — each defaulting to the
 * question just solved, so the fastest path is one tap on Generate. The set
 * streams in question by question; each is attempted and marked on the spot.
 * When a set is finished, the next one is one tap away at the same, a harder
 * or an easier level.
 */
const HINTS_KEY = "dsolve:practice-hints";

export function Practice() {
  const study = useStudy();
  const original = study?.classification.difficulty ?? 3;

  const [request, setRequest] = useState<PracticeRequest>({
    difficulty: Math.round(original),
    format: "original",
    count: 3,
  });
  const [live, setLive] = useState<{ request: PracticeRequest; questions: PartialPracticeQuestion[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Hints on or off for every question, remembered on this device. Practice
  // only ever renders after a client-side load, so localStorage is there.
  const [hintsEnabled, setHintsEnabled] = useState(
    () => typeof window === "undefined" || localStorage.getItem(HINTS_KEY) !== "off",
  );
  const toggleHints = () => {
    localStorage.setItem(HINTS_KEY, hintsEnabled ? "off" : "on");
    setHintsEnabled(!hintsEnabled);
  };

  if (!study) return null;
  const sets = study.practice;
  const current = sets.at(-1) ?? null;
  const earlier = sets.slice(0, -1).reverse();
  const generating = live !== null;
  const setupVisible = !generating && (showSetup || sets.length === 0);

  const generate = (req: PracticeRequest = request) => {
    trackClient("practice_requested", { difficulty: req.difficulty, format: req.format, count: req.count });
    if (generating) return;
    setRequest(req);
    setError(null);
    setShowSetup(false);
    setLive({ request: req, questions: [] });
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));

    const controller = new AbortController();
    abortRef.current = controller;
    let final: SavedPracticeSet | null = null;

    postStudy(
      "/api/practice",
      { context: study.context, solveId: study.recordId, ...req },
      (e) => {
        if (e.t === "partial") setLive({ request: req, questions: e.questions });
        if (e.t === "set") {
          final = {
            id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            at: Date.now(),
            request: req,
            questions: e.questions,
            attempts: {},
          };
        }
      },
      controller.signal,
    )
      .then(() => {
        if (final) study.savePractice(final);
        else setError("No questions came back. Try again.");
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Something went wrong.");
        setShowSetup(true);
      })
      .finally(() => {
        setLive(null);
        abortRef.current = null;
      });
  };

  const cancel = () => {
    abortRef.current?.abort();
    setLive(null);
    setShowSetup(true);
  };

  const updateAttempt = (set: SavedPracticeSet, i: number, a: Attempt) =>
    study.savePractice({ ...set, attempts: { ...set.attempts, [i]: a } });

  return (
    <div className="flex flex-col gap-5">
      <div ref={topRef} className="scroll-mt-20" />

      {error ? (
        <p role="alert" className="rounded-lg border border-mark bg-mark-soft px-3 py-2 font-sans text-sm text-ink">
          {error}
        </p>
      ) : null}

      {setupVisible ? (
        <PracticeSetup
          request={request}
          original={original}
          originalFmt={FORMAT_TAG[originalFormat(study.classification)]}
          topic={study.classification.topic}
          onChange={setRequest}
          onGenerate={() => generate()}
          onCancel={sets.length ? () => setShowSetup(false) : undefined}
        />
      ) : null}

      {live ? (
        <LiveSet live={live} onCancel={cancel} />
      ) : current && !setupVisible ? (
        <SetView
          set={current}
          hintsEnabled={hintsEnabled}
          onToggleHints={toggleHints}
          onAttempt={(i, a) => updateAttempt(current, i, a)}
          onAgain={(delta) =>
            generate({
              ...current.request,
              difficulty: Math.min(5, Math.max(1, current.request.difficulty + delta)),
            })
          }
          onCustomise={() => {
            setRequest(current.request);
            setShowSetup(true);
          }}
        />
      ) : null}

      {earlier.length > 0 && !generating ? (
        <details className="group rounded-lg border border-rule">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-sans text-sm font-medium text-ink">
            <span>Earlier sets · {earlier.length}</span>
            <span aria-hidden className="text-ink-2 transition-transform group-open:rotate-180">
              ⌄
            </span>
          </summary>
          <ul className="divide-y divide-rule border-t border-rule">
            {earlier.map((s) => {
              const sc = scoreOf(s);
              return (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-sans text-sm text-ink">
                      {s.questions.length} × {DIFFICULTY_LABEL[s.request.difficulty]} · {FORMAT_LABEL[s.request.format]}
                    </p>
                    <p className="font-mono text-[0.7rem] text-ink-2">
                      {sc.correct}/{sc.total} correct ·{" "}
                      {new Date(s.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        // Move it to the end, where the current set lives.
                        study.removePractice(s.id);
                        study.savePractice(s);
                      }}
                      className="rounded-md px-2 py-1 font-sans text-xs font-medium text-work hover:bg-work-soft"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => study.removePractice(s.id)}
                      className="rounded-md px-2 py-1 font-sans text-xs font-medium text-ink-2 hover:text-mark"
                      aria-label="Delete set"
                    >
                      Delete
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ setup */

function PracticeSetup({
  request,
  original,
  originalFmt,
  topic,
  onChange,
  onGenerate,
  onCancel,
}: {
  request: PracticeRequest;
  original: number;
  originalFmt: string;
  topic: string;
  onChange: (r: PracticeRequest) => void;
  onGenerate: () => void;
  onCancel?: () => void;
}) {
  const set = (patch: Partial<PracticeRequest>) => onChange({ ...request, ...patch });
  const account = useAccount();
  // Mirrors /api/practice: one price per started block of five questions.
  const cost = account ? account.prices.practice * Math.ceil(request.count / 5) : null;
  const [customCount, setCustomCount] = useState(!(PRACTICE_COUNTS as readonly number[]).includes(request.count));
  const [countDraft, setCountDraft] = useState(String(request.count));

  return (
    <div className="rise flex flex-col gap-6 rounded-xl border border-rule bg-card p-4 sm:p-5">
      <div>
        <p className="font-sans text-sm text-ink-2">
          Fresh questions on <span className="font-medium text-ink">{topic || "this concept"}</span>, marked as
          you go. Full working unlocks once you&apos;ve tried every question.
        </p>
      </div>

      {/* difficulty */}
      <fieldset>
        <legend className="eyebrow mb-2.5">Difficulty</legend>
        <div className="grid grid-cols-5 gap-1.5" role="radiogroup">
          {[1, 2, 3, 4, 5].map((d) => {
            const on = request.difficulty === d;
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ difficulty: d })}
                className={`relative flex flex-col items-center gap-1 rounded-lg border px-1 pb-2 pt-2.5 transition-colors ${
                  on ? "border-work bg-work-soft" : "border-rule hover:border-rule-strong"
                }`}
              >
                <DifficultyBars level={d} on={on} />
                <span className={`font-sans text-[0.7rem] font-medium leading-tight sm:text-xs ${on ? "text-work" : "text-ink-2"}`}>
                  {DIFFICULTY_LABEL[d]}
                </span>
                {d === Math.round(original) ? (
                  <span className="absolute -top-2 rounded-full border border-rule bg-card px-1.5 font-mono text-[0.55rem] uppercase tracking-wider text-ink-2">
                    original
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* format */}
      <fieldset>
        <legend className="eyebrow mb-2.5">Question type</legend>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup">
          {PRACTICE_FORMATS.map((f: PracticeFormatChoice) => {
            const on = request.format === f;
            return (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => set({ format: f })}
                className={`flex flex-col items-start rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  on ? "border-work bg-work-soft" : "border-rule hover:border-rule-strong"
                } ${f === "original" ? "col-span-2 sm:col-span-1" : ""}`}
              >
                <span className={`font-sans text-sm font-medium ${on ? "text-work" : "text-ink"}`}>{FORMAT_LABEL[f]}</span>
                <span className="mt-0.5 font-sans text-[0.7rem] leading-snug text-ink-2">
                  {f === "original" ? originalFmt : FORMAT_HINT[f]}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* count */}
      <fieldset>
        <legend className="eyebrow mb-2.5">How many</legend>
        <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-lg border border-rule p-0.5" role="radiogroup">
          {PRACTICE_COUNTS.map((n: PracticeCount) => {
            const on = request.count === n && !customCount;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setCustomCount(false);
                  set({ count: n });
                }}
                className={`h-9 min-w-14 rounded-md px-3 font-sans text-sm font-medium transition-colors ${
                  on ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"
                }`}
              >
                {n}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={customCount}
            onClick={() => setCustomCount(true)}
            className={`h-9 rounded-md px-3 font-sans text-sm font-medium transition-colors ${
              customCount ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"
            }`}
          >
            Custom
          </button>
        </div>
        {customCount ? (
          <label className="flex items-center gap-2 font-sans text-sm text-ink-2">
            <input
              type="number"
              inputMode="numeric"
              min={MIN_PRACTICE_COUNT}
              max={MAX_PRACTICE_COUNT}
              autoFocus
              value={countDraft}
              onChange={(e) => {
                setCountDraft(e.target.value);
                const n = Number(e.target.value);
                if (e.target.value !== "" && Number.isFinite(n)) set({ count: clampCount(n) });
              }}
              onBlur={() => setCountDraft(String(request.count))}
              className="h-9 w-20 rounded-lg border border-rule-strong bg-paper px-3 font-mono text-sm text-ink outline-none focus:border-work"
              aria-label={`Number of questions, ${MIN_PRACTICE_COUNT} to ${MAX_PRACTICE_COUNT}`}
            />
            <span className="text-xs">
              {MIN_PRACTICE_COUNT}–{MAX_PRACTICE_COUNT} questions
            </span>
          </label>
        ) : null}
        </div>
      </fieldset>

      <div className="flex flex-col-reverse gap-3 border-t border-rule pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-sans text-xs text-ink-2">
          {request.count} × {DIFFICULTY_LABEL[request.difficulty]} ·{" "}
          {request.format === "original" ? originalFmt : FORMAT_LABEL[request.format]}
        </p>
        <div className="flex gap-2">
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="h-11 rounded-lg border border-rule px-4 font-sans text-sm font-medium text-ink-2 hover:text-ink"
            >
              Cancel
            </button>
          ) : null}
          <button
            type="button"
            onClick={onGenerate}
            className="h-11 flex-1 rounded-lg bg-work px-5 font-sans text-sm font-semibold text-paper transition-opacity hover:opacity-90 sm:flex-none"
          >
            Generate {request.count === 1 ? "a question" : `${request.count} questions`}
            {cost !== null ? ` · ${cost ? `${cost} credit${cost === 1 ? "" : "s"}` : "free"}` : ""} →
          </button>
        </div>
      </div>
    </div>
  );
}

function DifficultyBars({ level, on }: { level: number; on: boolean }) {
  return (
    <span aria-hidden className="flex h-4 items-end gap-[3px]">
      {[1, 2, 3, 4, 5].map((b) => (
        <span
          key={b}
          style={{ height: `${4 + b * 2.4}px` }}
          className={`w-[3px] rounded-full transition-colors ${
            b <= level ? (on ? "bg-work" : "bg-ink-2") : "bg-rule"
          }`}
        />
      ))}
    </span>
  );
}

/* ---------------------------------------------------------------- sets */

function SetHeader({
  request,
  score,
  dots,
}: {
  request: PracticeRequest;
  score?: { correct: number; done: number; total: number };
  dots: ("correct" | "partial" | "wrong" | "seen" | "open" | "pending")[];
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="font-sans text-sm font-semibold text-ink">
          {DIFFICULTY_LABEL[request.difficulty]} · {FORMAT_LABEL[request.format]}
        </p>
        {score ? (
          <p className="font-mono text-[0.7rem] text-ink-2">
            {score.done}/{score.total} tried · {score.correct} correct
          </p>
        ) : null}
      </div>
      <ol className="flex items-center gap-1" aria-label="Progress">
        {dots.map((d, i) => (
          <li
            key={i}
            title={`Q${i + 1}: ${d}`}
            className={`h-2 w-6 rounded-full transition-colors ${
              d === "correct"
                ? "bg-work"
                : d === "partial"
                  ? "bg-work/50"
                  : d === "wrong"
                    ? "bg-mark"
                    : d === "seen"
                      ? "bg-rule-strong"
                      : d === "pending"
                        ? "bg-rule pulsing"
                        : "bg-rule"
            }`}
          />
        ))}
      </ol>
    </div>
  );
}

function LiveSet({
  live,
  onCancel,
}: {
  live: { request: PracticeRequest; questions: PartialPracticeQuestion[] };
  onCancel: () => void;
}) {
  const { request, questions } = live;
  const dots = Array.from({ length: request.count }, (_, i) => (questions[i]?.question ? "open" : "pending") as "open" | "pending");
  return (
    <div className="flex flex-col gap-4">
      <SetHeader request={request} dots={dots} />
      <div className="flex items-center justify-between gap-3 rounded-lg bg-work-soft px-3 py-2">
        <p className="eyebrow pulsing !text-work">
          Writing {Math.min(questions.length || 1, request.count)} of {request.count} — each one is solved before it&apos;s
          marked
        </p>
        <button type="button" onClick={onCancel} className="font-sans text-xs font-medium text-ink-2 hover:text-mark">
          Cancel
        </button>
      </div>
      {(questions.length ? questions : [{}]).map((q, i) => (
        <PracticeQuestionCard key={i} index={i} question={q} ready={false} onChange={() => {}} />
      ))}
    </div>
  );
}

function SetView({
  set,
  hintsEnabled,
  onToggleHints,
  onAttempt,
  onAgain,
  onCustomise,
}: {
  set: SavedPracticeSet;
  hintsEnabled: boolean;
  onToggleHints: () => void;
  onAttempt: (i: number, a: Attempt) => void;
  onAgain: (difficultyDelta: number) => void;
  onCustomise: () => void;
}) {
  const score = scoreOf(set);
  const dots = set.questions.map((_, i) => {
    const a = set.attempts[i];
    if (!a) return "open" as const;
    if (a.marking?.verdict === "correct" || a.selfMarked === "got-it") return "correct" as const;
    if (a.selfMarked === "not-quite" || (a.marking?.verdict === "wrong" && a.solutionShown)) return "wrong" as const;
    if (a.marking?.verdict === "partial") return "partial" as const;
    if (a.solutionShown || a.submitted) return "seen" as const;
    if (a.marking?.verdict === "wrong") return "wrong" as const;
    return "open" as const;
  });
  const finished = set.questions.every((_, i) => isDone(set.attempts[i]));
  const tried = triedCount(set);
  const unlocked = tried === set.questions.length;
  const d = set.request.difficulty;

  return (
    <div className="flex flex-col gap-4">
      <SetHeader request={set.request} score={{ ...score, done: tried }} dots={dots} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rule bg-card px-3 py-2">
        <p className={`font-sans text-xs ${unlocked ? "text-work" : "text-ink-2"}`}>
          {unlocked
            ? "Solutions unlocked."
            : `🔒 Solutions unlock after you try every question · ${tried}/${set.questions.length} tried`}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={hintsEnabled}
          onClick={onToggleHints}
          className="flex items-center gap-2 font-sans text-xs font-medium text-ink-2 hover:text-ink"
        >
          Hints
          <span
            aria-hidden
            className={`relative h-5 w-9 rounded-full transition-colors ${hintsEnabled ? "bg-work" : "bg-rule-strong"}`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-paper shadow-sm transition-all ${
                hintsEnabled ? "left-[1.125rem]" : "left-0.5"
              }`}
            />
          </span>
          <span className="w-6 text-left">{hintsEnabled ? "On" : "Off"}</span>
        </button>
      </div>

      {set.questions.map((q, i) => (
        <PracticeQuestionCard
          key={`${set.id}-${i}`}
          index={i}
          question={q}
          attempt={set.attempts[i]}
          ready
          solutionsUnlocked={unlocked}
          hintsEnabled={hintsEnabled}
          onChange={(a) => onAttempt(i, a)}
        />
      ))}

      <div
        className={`rounded-xl border p-4 ${finished ? "rise border-work/40 bg-work-soft" : "border-dashed border-rule"}`}
      >
        {finished ? (
          <p className="mb-3 font-sans text-sm text-ink">
            <span className="font-semibold">
              {score.correct} of {score.total} correct.
            </span>{" "}
            {score.correct === score.total
              ? d < 5
                ? "Clean sweep — try a harder set."
                : "Clean sweep at the top level."
              : score.correct === 0
                ? "Read the working, then try an easier set to build up."
                : "Good progress. Another set at this level will lock it in."}
          </p>
        ) : (
          <p className="mb-3 font-sans text-xs text-ink-2">Want more? Generate another set any time.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {d < 5 ? (
            <SetAction primary={finished && score.correct === score.total} onClick={() => onAgain(1)}>
              Harder ↑
            </SetAction>
          ) : null}
          <SetAction primary={finished && score.correct > 0 && score.correct < score.total} onClick={() => onAgain(0)}>
            Same again
          </SetAction>
          {d > 1 ? (
            <SetAction primary={finished && score.correct === 0} onClick={() => onAgain(-1)}>
              Easier ↓
            </SetAction>
          ) : null}
          <SetAction onClick={onCustomise}>Change settings</SetAction>
        </div>
      </div>
    </div>
  );
}

function SetAction({ children, onClick, primary = false }: { children: React.ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-10 rounded-lg px-4 font-sans text-sm font-medium transition-colors ${
        primary ? "bg-work text-paper hover:opacity-90" : "border border-rule bg-card text-ink hover:border-work hover:text-work"
      }`}
    >
      {children}
    </button>
  );
}
