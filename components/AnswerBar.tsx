"use client";

import { MathInline } from "./MathMarkdown";
import { useStudy } from "./study/StudyContext";

/**
 * The answer, pinned within thumb reach on a phone once it exists.
 *
 * On a long solution the answer scrolls far off screen, and "what did it come
 * out to" is the question a student asks most often while reading back through
 * the working. Desktop has the room to keep it inline, so this is mobile-only.
 */
export function AnswerBar({
  finalAnswer,
  answerChoice,
  onNew,
}: {
  finalAnswer: string;
  answerChoice?: string | null;
  onNew: () => void;
}) {
  const study = useStudy();
  return (
    <div className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-rule bg-card/95 px-4 py-3 backdrop-blur sm:hidden">
      <div className="flex items-center gap-3">
        <div className="scroll-x min-w-0 flex-1">
          <span className="eyebrow mr-2">Answer</span>
          <span className="whitespace-nowrap text-ink">
            {answerChoice ? (
              <span className="mr-2 font-mono font-medium text-mark">{answerChoice}</span>
            ) : null}
            <MathInline>{finalAnswer}</MathInline>
          </span>
        </div>
        {study ? (
          <button
            type="button"
            onClick={() => study.openStudy("practice")}
            className="shrink-0 rounded-md bg-work px-3 py-2 font-sans text-sm font-medium text-paper active:opacity-90"
          >
            Practise
          </button>
        ) : null}
        <button
          type="button"
          onClick={onNew}
          className="shrink-0 rounded-md border border-rule px-3 py-2 font-sans text-sm font-medium text-ink active:bg-work-soft"
        >
          New
        </button>
      </div>
    </div>
  );
}
