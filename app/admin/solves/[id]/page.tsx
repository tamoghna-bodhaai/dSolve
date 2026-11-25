"use client";

import Link from "next/link";
import { use } from "react";
import { Badge, ErrorNote, PageTitle, Section, Stat, Table, secs, td, tdNum, usd, useAdmin, when } from "@/components/admin/kit";
import { MathMarkdown } from "@/components/MathMarkdown";
import { SolutionView } from "@/components/SolutionView";
import type { CallRecord } from "@/lib/budget";
import type { SolveMeta } from "@/lib/events";
import type { ChatMessage } from "@/lib/history";
import type { SavedPracticeSet } from "@/lib/practice";
import type { Classification, Solution } from "@/lib/schemas";
import type { Tier } from "@/lib/router";

interface Detail {
  solve: {
    id: string;
    email: string;
    user_id: string;
    created_at: string;
    source: string;
    instruction: string;
    try_first: boolean;
    locked: boolean;
    status: string;
    classification: Classification | null;
    solution: Solution | null;
    tier: Tier | null;
    meta: SolveMeta | null;
    thumb: string | null;
    thread: ChatMessage[];
    explanations: Record<string, string>;
    practice: SavedPracticeSet[];
    hint_used: boolean;
    gave_up: boolean;
    cost_usd: number;
    credits: number;
  };
  attempts: {
    id: number;
    photo: string | null;
    review: AttemptReviewView | null;
    verdict: string | null;
    credits: number;
    cost_usd: number;
    created_at: string;
  }[];
  usage: { id: number; kind: string; credits: number; cost_usd: number; ms: number; status: string; error: string; calls: CallRecord[]; created_at: string }[];
}

interface AttemptReviewView {
  verdict: string;
  transcript: string;
  finalAnswerMatches: boolean;
  firstError: { quote: string; stepIndex: number | null; explanation: string } | null;
  strengths: string[];
  fixes: string[];
}

export default function SolveDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, error, reload } = useAdmin<Detail>(`/api/admin/solves/${id}`);

  if (!data) {
    return (
      <>
        <ErrorNote error={error} retry={reload} />
        {!error ? <p className="eyebrow pulsing">Loading</p> : null}
      </>
    );
  }

  const s = data.solve;
  const allCalls = data.usage.flatMap((u) => (u.calls ?? []).map((c) => ({ ...c, kind: u.kind })));
  const totalCost = data.usage.reduce((n, u) => n + u.cost_usd, 0);
  const totalCredits = data.usage.reduce((n, u) => n + u.credits, 0);

  return (
    <>
      <p className="mb-2 font-sans text-xs">
        <Link href="/admin/solves" className="text-work hover:underline">
          ← Solves
        </Link>
      </p>
      <PageTitle
        title={s.classification?.topic || "Untitled"}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/students/${s.user_id}`} className="text-work hover:underline">
              {s.email}
            </Link>
            <span>· {when(s.created_at)}</span>
            <Badge tone={s.status === "ok" ? "ok" : "mark"}>{s.status}</Badge>
            {s.tier ? <Badge>{s.tier}</Badge> : null}
            {s.source !== "photo" ? <Badge>{s.source}</Badge> : null}
            {s.try_first ? (
              <Badge tone="work">
                try-first · {s.locked ? "still locked" : s.gave_up ? "gave up" : "unlocked"}
                {s.hint_used ? " · used hint" : ""}
              </Badge>
            ) : null}
          </span>
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Model spend (all activity)" value={usd(totalCost, 4)} sub={`solve ${usd(s.cost_usd, 4)}`} />
        <Stat label="Credits charged" value={totalCredits} />
        <Stat label="Solve time" value={secs(s.meta?.totalMs)} sub={s.meta?.solverModel ?? undefined} />
        <Stat
          label="Answer check"
          value={<span className="text-base">{s.meta?.check?.status ?? "—"}</span>}
          tone={s.meta?.check?.status === "disagreed" ? "mark" : undefined}
          sub={s.meta?.check?.note}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          {s.classification && s.solution ? (
            <SolutionView classification={s.classification} tier={s.tier} draft={s.solution} streaming={false} meta={s.meta} showMeta />
          ) : (
            <p className="rounded-lg border border-rule bg-card p-4 font-sans text-sm text-ink-2">No solution was produced.</p>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          {s.thumb ? (
            <Section title="The photo (thumbnail)">
              {/* eslint-disable-next-line @next/next/no-img-element -- stored data URL */}
              <img src={s.thumb} alt="Question as photographed" className="w-full rounded-lg border border-rule bg-card object-contain p-2" />
            </Section>
          ) : null}
          {s.instruction ? (
            <Section title="Student's instruction">
              <p className="rounded-lg border border-rule bg-card p-3 font-sans text-sm text-ink">{s.instruction}</p>
            </Section>
          ) : null}
          {s.classification ? (
            <Section title="Intake">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-rule bg-card p-3 font-sans text-xs">
                <dt className="text-ink-2">Level</dt>
                <dd>{s.classification.level}</dd>
                <dt className="text-ink-2">Difficulty</dt>
                <dd>{s.classification.difficulty}/5</dd>
                <dt className="text-ink-2">Type</dt>
                <dd>{s.classification.questionType}</dd>
                <dt className="text-ink-2">Questions</dt>
                <dd>{s.classification.questionCount}</dd>
                <dt className="text-ink-2">Read confidence</dt>
                <dd>{Math.round((s.classification.confidence ?? 0) * 100)}%</dd>
                {s.classification.imageIssues?.length ? (
                  <>
                    <dt className="text-ink-2">Image issues</dt>
                    <dd className="text-mark">{s.classification.imageIssues.join("; ")}</dd>
                  </>
                ) : null}
              </dl>
              <details className="mt-2">
                <summary className="cursor-pointer font-sans text-xs text-work">Raw classification JSON</summary>
                <pre className="mt-1 max-h-72 overflow-auto rounded-lg border border-rule bg-card p-2 font-mono text-[0.6875rem] text-ink-2">
                  {JSON.stringify(s.classification, null, 2)}
                </pre>
              </details>
            </Section>
          ) : null}
        </aside>
      </div>

      <Section title="Every model call">
        <Table head={["For", "Role", "Model", "In tok", "Out tok", "Cost", "Time", ""]}>
          {allCalls.map((c, i) => (
            <tr key={i}>
              <td className={td}>{c.kind}</td>
              <td className={td}>{c.role}</td>
              <td className={`${td} font-mono text-xs`}>{c.model}</td>
              <td className={tdNum}>{c.inputTokens ?? "—"}</td>
              <td className={tdNum}>{c.outputTokens ?? "—"}</td>
              <td className={tdNum}>
                {usd(c.cost)}
                {c.estimated ? <span className="text-ink-2">*</span> : null}
              </td>
              <td className={tdNum}>{secs(c.ms)}</td>
              <td className={`${td} text-mark`}>{c.failed ?? ""}</td>
            </tr>
          ))}
        </Table>
        <p className="mt-1 font-sans text-[0.6875rem] text-ink-2">* estimated from token counts; OpenRouter did not report a cost.</p>
      </Section>

      {data.attempts.length ? (
        <Section title={`Try-first attempts · ${data.attempts.length}`}>
          <div className="grid gap-4 md:grid-cols-2">
            {data.attempts.map((a, i) => (
              <div key={a.id} className="rounded-lg border border-rule bg-card p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="eyebrow">
                    Attempt {i + 1} · {when(a.created_at)}
                  </span>
                  <Badge tone={a.verdict === "correct" ? "ok" : a.verdict === "partial" ? "work" : "mark"}>{a.verdict ?? "—"}</Badge>
                </div>
                {a.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element -- stored data URL
                  <img src={a.photo} alt={`Attempt ${i + 1}`} className="mb-2 max-h-64 w-full rounded border border-rule object-contain" />
                ) : null}
                {a.review?.firstError ? (
                  <p className="font-sans text-xs text-ink">
                    <span className="text-mark">First slip:</span> “{a.review.firstError.quote}” — {a.review.firstError.explanation}
                  </p>
                ) : null}
                <p className="mt-1 font-sans text-[0.6875rem] text-ink-2">
                  {a.credits} credit · {usd(a.cost_usd)}
                </p>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {s.thread?.length ? (
        <Section title={`Doubts asked · ${s.thread.filter((m) => m.role === "user").length}`}>
          <div className="flex flex-col gap-2 rounded-lg border border-rule bg-card p-3">
            {s.thread.map((m, i) => (
              <div key={i} className={m.role === "user" ? "font-sans text-sm font-medium text-ink" : "border-l-2 border-rule pl-3 text-sm"}>
                {m.role === "user" ? m.content : <MathMarkdown>{m.content}</MathMarkdown>}
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      {s.practice?.length ? (
        <Section title={`Practice sets · ${s.practice.length}`}>
          <Table head={["When", "Format", "Difficulty", "Questions", "Attempted"]}>
            {s.practice.map((p) => (
              <tr key={p.id}>
                <td className={`${td} whitespace-nowrap`}>{when(p.at)}</td>
                <td className={td}>{p.request.format}</td>
                <td className={tdNum}>{p.request.difficulty}</td>
                <td className={tdNum}>{p.questions.length}</td>
                <td className={tdNum}>{Object.keys(p.attempts ?? {}).length}</td>
              </tr>
            ))}
          </Table>
        </Section>
      ) : null}
    </>
  );
}
