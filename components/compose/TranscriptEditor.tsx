"use client";

import { useState } from "react";
import { MathMarkdown } from "@/components/MathMarkdown";
import { useAccount } from "@/lib/account";
import type { Classification } from "@/lib/schemas";

/**
 * What intake read from the photo, and a way to fix it.
 *
 * A misread digit poisons everything downstream — the working, the doubts,
 * the practice set — so the transcript is one tap away under every solution,
 * and correcting it re-solves from the student's text, which then outranks
 * the photo.
 */
export function TranscriptEditor({
  classification,
  onResolve,
  disabled,
  defaultOpen = false,
}: {
  classification: Classification;
  onResolve: (edited: Classification) => void;
  disabled?: boolean;
  defaultOpen?: boolean;
}) {
  const account = useAccount();
  const [open, setOpen] = useState(defaultOpen);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(classification.questionText);
  const [options, setOptions] = useState(classification.options.join("\n"));

  const changed = text.trim() !== classification.questionText.trim() || options.trim() !== classification.options.join("\n").trim();
  const count = Math.min(classification.questionCount, account?.maxQuestions ?? 4);
  const cost = count * (account?.prices.solve ?? 1);

  return (
    <section className="rounded-lg border border-rule bg-card">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
      >
        <span className="eyebrow">What dSolve read{classification.selection.length ? ` · ${classification.selection.join(", ")}` : ""}</span>
        <span className="font-sans text-xs font-medium text-work">{open ? "Hide" : "Check / fix"}</span>
      </button>

      {open ? (
        <div className="border-t border-rule px-4 py-3">
          {!editing ? (
            <>
              <MathMarkdown className="text-[0.95rem] text-ink">{classification.questionText}</MathMarkdown>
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
              {classification.imageIssues.length ? (
                <p className="mt-3 font-sans text-xs text-mark">Unclear in the photo: {classification.imageIssues.join("; ")}</p>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setEditing(true)}
                  className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink hover:border-work hover:text-work disabled:opacity-40"
                >
                  Something&apos;s misread — fix it
                </button>
                <span className="font-sans text-xs text-ink-2">
                  Read with {Math.round(classification.confidence * 100)}% confidence.
                </span>
              </div>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!changed) return;
                onResolve({
                  ...classification,
                  questionText: text.trim(),
                  options: options.split("\n").map((o) => o.trim()).filter(Boolean),
                  imageIssues: [],
                  confidence: 1,
                });
              }}
              className="flex flex-col gap-3"
            >
              <label className="flex flex-col gap-1">
                <span className="font-sans text-xs text-ink-2">Question — correct any number, sign or word. Maths in $…$.</span>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  rows={Math.min(12, Math.max(4, text.split("\n").length + 1))}
                  autoFocus
                  className="resize-y rounded-md border border-rule bg-paper px-3 py-2 font-mono text-sm text-ink focus:border-work focus:outline-none"
                />
              </label>
              {classification.questionType === "mcq" || classification.options.length ? (
                <label className="flex flex-col gap-1">
                  <span className="font-sans text-xs text-ink-2">Options, one per line, without the letter</span>
                  <textarea
                    value={options}
                    onChange={(e) => setOptions(e.target.value)}
                    rows={4}
                    className="resize-y rounded-md border border-rule bg-paper px-3 py-2 font-mono text-sm text-ink focus:border-work focus:outline-none"
                  />
                </label>
              ) : null}
              {changed && /\$|\\/.test(text) ? (
                <div className="rounded-md border border-rule px-3 py-2">
                  <p className="eyebrow mb-1">Preview</p>
                  <MathMarkdown className="text-sm text-ink">{text}</MathMarkdown>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={!changed || disabled}
                  className="rounded-md bg-ink px-3 py-1.5 font-sans text-sm font-medium text-paper hover:opacity-90 disabled:opacity-40"
                >
                  Re-solve with this · {cost} credit{cost === 1 ? "" : "s"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setText(classification.questionText);
                    setOptions(classification.options.join("\n"));
                  }}
                  className="font-sans text-xs font-medium text-ink-2 hover:text-ink"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      ) : null}
    </section>
  );
}
