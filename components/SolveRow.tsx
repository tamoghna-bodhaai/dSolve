"use client";

import Link from "next/link";
import { type SolveRecord, titleOf } from "@/lib/history";
import type { Classification } from "@/lib/schemas";

const SUBJECT_SHORT: Record<Classification["subject"], string> = {
  mathematics: "Maths",
  physics: "Phys",
  chemistry: "Chem",
  other: "—",
};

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
          <span
            aria-hidden
            className="graph-paper h-11 w-11 shrink-0 rounded border border-rule"
          />
        )}

        <span className="min-w-0 flex-1">
          <span className="block truncate font-sans text-sm font-medium text-ink">
            {titleOf(record)}
          </span>
          <span className="mt-0.5 flex items-baseline gap-2 font-mono text-[0.6875rem] uppercase tracking-wider text-ink-2">
            <span>{SUBJECT_SHORT[record.classification.subject]}</span>
            <span aria-hidden>·</span>
            <span>{time}</span>
            {record.locked ? (
              <span className="normal-case tracking-normal text-work">try first · locked</span>
            ) : record.classification.imageIssues.length > 0 ? (
              <span className="text-mark normal-case tracking-normal">photo unclear</span>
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
