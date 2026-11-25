"use client";

import Link from "next/link";
import { type SolveRecord, titleOf } from "@/lib/history";
import type { Classification } from "@/lib/schemas";

const SUBJECT_SHORT: Record<Classification["subject"], string> = {
  mathematics: "Maths",
  physics: "Physics",
  chemistry: "Chemistry",
  other: "—",
};

/**
 * The question as one plain line, for telling apart two solves with the same
 * topic. LaTeX is stripped to its letters and digits, which reads well enough
 * at this size: `$(k-1)x^2 + 2kx$` becomes "(k-1)x^2 + 2kx".
 */
export function excerptOf(questionText: string): string {
  return questionText
    .replace(/\^\{?\\circ\}?/g, "°")
    .replace(/\\times/g, "×")
    .replace(/\\(?:text|mathrm|mathbf)\{([^}]*)\}/g, "$1")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[$\\{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** What the student has done with a solve since, in a few words. */
function statusOf(record: SolveRecord): { text: string; tone: "work" | "mark" | "muted" } | null {
  if (record.locked) return { text: "try first · locked", tone: "work" };
  if (record.gaveUp) return { text: "solution revealed", tone: "muted" };
  // A try-first solve unlocks only on a correct attempt or giving up.
  if (record.tryFirst) return { text: "you solved it", tone: "work" };
  const sets = record.practiceSets ?? record.practice?.length ?? 0;
  if (sets > 0) return { text: `practised · ${sets} set${sets === 1 ? "" : "s"}`, tone: "muted" };
  if (record.classification.imageIssues.length > 0) return { text: "photo unclear", tone: "mark" };
  return null;
}

/**
 * One saved solve, as a row.
 *
 * The thumbnail does most of the work: a student recognises their own photo of
 * a question far faster than they read a topic name, and the topic is often
 * the same four words across a dozen entries.
 */
export function SolveRow({
  record,
  onDelete,
}: {
  record: SolveRecord;
  onDelete?: (id: string) => void;
}) {
  const time = new Date(record.at).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const excerpt = excerptOf(record.classification.questionText);
  const status = statusOf(record);

  return (
    <li className="group relative flex items-stretch">
      <Link
        href={`/s/${record.id}`}
        className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pr-2 hover:bg-card"
      >
        {record.thumb ? (
          // Saved thumbnails are data URLs in IndexedDB, so there is no remote
          // request to optimise and next/image would only add a layer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={record.thumb}
            alt=""
            className="h-11 w-11 shrink-0 rounded border border-rule object-cover"
          />
        ) : (
          // A typed question has no photo; say so rather than show an empty frame.
          <span
            aria-hidden
            className="graph-paper grid h-11 w-11 shrink-0 place-items-center rounded border border-rule font-serif text-base italic text-ink-2"
          >
            Aa
          </span>
        )}

        <span className="min-w-0 flex-1">
          <span className="block truncate font-sans text-sm font-medium text-ink">
            {titleOf(record)}
          </span>
          {excerpt ? (
            <span className="block truncate font-serif text-[0.8125rem] text-ink-2">{excerpt}</span>
          ) : null}
          <span className="mt-0.5 flex items-baseline gap-2 font-mono text-[0.6875rem] uppercase tracking-wider text-ink-2">
            <span>{SUBJECT_SHORT[record.classification.subject]}</span>
            <span aria-hidden>·</span>
            <span>{time}</span>
            {status ? (
              <span
                className={`normal-case tracking-normal ${
                  status.tone === "work" ? "text-work" : status.tone === "mark" ? "text-mark" : ""
                }`}
              >
                {status.text}
              </span>
            ) : null}
          </span>
        </span>
      </Link>

      {onDelete ? (
        <button
          type="button"
          onClick={() => onDelete(record.id)}
          aria-label={`Delete “${titleOf(record)}”`}
          // Hidden until hover on a pointer device, but always reachable by
          // keyboard and always present on touch, where there is no hover.
          className="shrink-0 px-3 font-mono text-xs text-ink-2 opacity-100 hover:text-mark focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
        >
          Delete
        </button>
      ) : null}
    </li>
  );
}
