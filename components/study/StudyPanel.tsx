"use client";

import Link from "next/link";
import { FollowUp } from "./FollowUp";
import { Practice } from "./Practice";
import { useStudy } from "./StudyContext";

/**
 * "Keep going" under a finished solution: ask a doubt, or practise similar.
 *
 * Practice opens on its own page (`/s/[id]/practice`) once the solve is
 * saved; only in the moment before the save lands does it fall back to the
 * inline tab.
 */
export function StudyPanel() {
  const study = useStudy();
  if (!study) return null;
  const { tab, setTab, thread, practice, practiceHref } = study;
  const tabs = [
    { id: "ask" as const, label: "Ask a doubt", count: thread.filter((m) => m.role === "user").length },
    { id: "practice" as const, label: "Practise similar", count: practice.length },
  ];
  const tabClass = (on: boolean) =>
    `flex h-11 items-center justify-center gap-2 rounded-lg font-sans text-sm font-medium transition-colors ${
      on ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"
    }`;
  const badge = (n: number, on: boolean) =>
    n > 0 ? <span className={`rounded-full px-1.5 font-mono text-[0.65rem] ${on ? "bg-paper/20" : "bg-rule"}`}>{n}</span> : null;

  return (
    <section id="study" className="rise mt-10 scroll-mt-4 border-t border-rule pt-6">
      <h2 className="eyebrow mb-3">Keep going</h2>
      <div role="tablist" aria-label="Study tools" className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-rule bg-card p-1">
        {tabs.map((t) => {
          if (t.id === "practice" && practiceHref && tab !== "practice") {
            return (
              <Link key={t.id} href={practiceHref} className={tabClass(false)}>
                {t.label} <span aria-hidden>→</span>
                {badge(t.count, false)}
              </Link>
            );
          }
          const on = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`study-${t.id}`}
              onClick={() => setTab(t.id)}
              className={tabClass(on)}
            >
              {t.label}
              {badge(t.count, on)}
            </button>
          );
        })}
      </div>
      <div id="study-ask" role="tabpanel" hidden={tab !== "ask"}>
        <FollowUp />
      </div>
      {/* Kept mounted if it was opened inline, so a set being written isn't
          cut off when the save lands mid-way. */}
      {!practiceHref || tab === "practice" ? (
        <div id="study-practice" role="tabpanel" hidden={tab !== "practice"}>
          <Practice />
        </div>
      ) : null}
    </section>
  );
}
