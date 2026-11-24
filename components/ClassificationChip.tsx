"use client";

import type { Tier } from "@/lib/router";
import type { Classification } from "@/lib/schemas";

const LEVEL_LABEL: Record<Classification["level"], string> = {
  school: "Class 6–10",
  board: "Class 11–12",
  "jee-main": "JEE Main",
  neet: "NEET",
  "jee-advanced": "JEE Advanced",
};

const SUBJECT_LABEL: Record<Classification["subject"], string> = {
  mathematics: "Maths",
  physics: "Physics",
  chemistry: "Chemistry",
  other: "Unrecognised",
};

/**
 * What the intake pass read, shown the moment it lands.
 *
 * This exists for a reason beyond decoration: a hard question can take half a
 * minute to solve, and this is the first true thing we can say. It also lets a
 * student catch a misread subject or topic before reading a wrong solution.
 */
export function ClassificationChip({
  classification: c,
  tier,
}: {
  classification: Classification;
  tier: Tier | null;
}) {
  return (
    <div className="rise flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="rounded-full bg-work-soft px-2.5 py-1 font-mono text-[0.6875rem] font-medium uppercase tracking-wider text-work">
        {SUBJECT_LABEL[c.subject]}
      </span>

      {c.topic ? <span className="font-sans text-sm text-ink">{c.topic}</span> : null}

      <span className="eyebrow">{LEVEL_LABEL[c.level]}</span>

      <span className="flex items-center gap-1" title={`Difficulty ${c.difficulty} of 5`}>
        <span className="eyebrow">difficulty</span>
        <span className="flex gap-[3px]" aria-label={`Difficulty ${c.difficulty} of 5`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              aria-hidden
              className={`h-1.5 w-1.5 rounded-full ${
                n <= c.difficulty ? "bg-work" : "bg-rule"
              }`}
            />
          ))}
        </span>
      </span>

      {c.selection?.length ? (
        <span className="rounded-full border border-work px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider text-work">
          solving {c.selection.join(", ")}
        </span>
      ) : null}

      {/* A bumped tier is worth surfacing: it tells the student the photo was
          marginal, which is actionable next time. */}
      {tier === "hard" ? <span className="eyebrow">deep reasoning</span> : null}

      {c.imageIssues.length > 0 ? (
        <span
          className="font-sans text-xs text-mark"
          title={c.imageIssues.join("; ")}
        >
          photo unclear in places
        </span>
      ) : null}
    </div>
  );
}
