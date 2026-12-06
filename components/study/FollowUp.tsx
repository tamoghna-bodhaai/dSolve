"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MathMarkdown } from "../MathMarkdown";
import { useStudy } from "./StudyContext";

/**
 * "Ask a doubt": a short conversation about THIS solution.
 *
 * Suggested questions are tailored to the question type, because a blank box
 * is the hardest place to start — most students know they are confused long
 * before they can phrase why.
 */
export function FollowUp() {
  const study = useStudy();
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const suggestions = useMemo(() => {
    if (!study) return [];
    const c = study.classification;
    const list = ["Why this approach and not another?", "Is there a faster shortcut for the exam?"];
    if (c.subject === "physics") list.push("What would change if friction / air resistance were included?");
    else if (c.subject === "chemistry") list.push("What's the underlying reason this happens?");
    else list.push("Can you explain the key idea with a simpler example?");
    if (c.questionType === "mcq") list.push("Why are the other options wrong?");
    else list.push("How can I check my answer quickly?");
    return list;
  }, [study]);

  // A step's "Ask about this" lands here with a prefill.
  const prefill = study?.pendingPrefill ?? null;
  const consume = study?.consumePrefill;
  useEffect(() => {
    if (prefill === null || !consume) return;
    // Defer so the input exists after the tab switch, and so the state update
    // does not cascade out of the effect body.
    const id = requestAnimationFrame(() => {
      setText(prefill);
      consume();
      const el = inputRef.current;
      if (el) {
        el.focus({ preventScroll: true });
        el.setSelectionRange(prefill.length, prefill.length);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [prefill, consume]);

  const threadLength = study?.thread.length ?? 0;
  const lastLength = study?.thread.at(-1)?.content.length ?? 0;
  useEffect(() => {
    if (threadLength) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [threadLength, lastLength]);

  // Grow with the text, up to a cap.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [text]);

  if (!study) return null;
  const { thread, threadBusy, threadError } = study;

  const send = (q = text) => {
    if (!q.trim() || threadBusy) return;
    study.ask(q);
    setText("");
  };

  return (
    <div className="flex flex-col gap-4">
      {thread.length === 0 ? (
        <div>
          <p className="font-sans text-sm text-ink-2">
            Stuck on a line, or wondering &ldquo;what if&rdquo;? Ask anything about this question.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="rounded-full border border-rule bg-card px-3 py-1.5 text-left font-sans text-sm text-ink transition-colors hover:border-work hover:text-work"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <ol className="flex flex-col gap-4" aria-live="polite">
          {thread.map((m, i) =>
            m.role === "user" ? (
              <li key={i} className="rise flex justify-end">
                <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-4 py-2.5 font-sans text-sm text-paper">
                  {m.content}
                </div>
              </li>
            ) : (
              <li key={i} className="rise flex gap-3">
                <span
                  aria-hidden
                  className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-work/40 bg-work-soft font-mono text-[0.65rem] font-semibold text-work"
                >
                  d
                </span>
                <div className="min-w-0 flex-1">
                  {m.content ? (
                    <MathMarkdown className="text-[0.95rem] text-ink">{m.content}</MathMarkdown>
                  ) : (
                    <p className="eyebrow pulsing pt-1.5">Thinking</p>
                  )}
                </div>
              </li>
            ),
          )}
        </ol>
      )}

      {threadError ? (
        <p role="alert" className="rounded-lg border border-mark bg-mark-soft px-3 py-2 font-sans text-sm text-ink">
          {threadError}
        </p>
      ) : null}

      <div ref={endRef} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex items-end gap-2 rounded-2xl border border-rule bg-card p-2 shadow-sm transition-colors focus-within:border-work"
      >
        <label htmlFor="followup-input" className="sr-only">
          Ask a follow-up question
        </label>
        <textarea
          id="followup-input"
          ref={inputRef}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={thread.length ? "Ask another doubt…" : "e.g. Why do we take cos θ here?"}
          className="min-h-10 flex-1 resize-none bg-transparent px-2 py-2 font-sans text-[0.95rem] text-ink outline-none placeholder:text-ink-2/70"
          enterKeyHint="send"
        />
        {threadBusy ? (
          <button
            type="button"
            onClick={study.stopAsking}
            className="h-10 shrink-0 rounded-xl border border-rule px-3 font-sans text-sm font-medium text-ink hover:border-mark hover:text-mark"
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={!text.trim()}
            className="h-10 shrink-0 rounded-xl bg-work px-4 font-sans text-sm font-medium text-paper transition-opacity disabled:opacity-40"
          >
            Ask
          </button>
        )}
      </form>

      {thread.length > 0 && !threadBusy ? (
        <div className="-mt-2 flex items-center justify-between gap-3 px-1">
          <span className="font-sans text-xs text-ink-2">Enter to send · Shift+Enter for a new line</span>
          <button
            type="button"
            onClick={study.clearThread}
            className="font-sans text-xs font-medium text-ink-2 hover:text-mark"
          >
            Clear conversation
          </button>
        </div>
      ) : null}
    </div>
  );
}
