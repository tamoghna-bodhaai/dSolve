"use client";

import Link from "next/link";
import { Badge, ErrorNote, PageTitle, Section, Stat, Table, ago, pct, secs, td, tdNum, usd, useAdmin } from "@/components/admin/kit";

interface Overview {
  totals: {
    requests_24h: number;
    failed_24h: number;
    active_24h: number;
    spend_24h: number;
    credits_24h: number;
    requests_7d: number;
    failed_7d: number;
    active_7d: number;
    spend_7d: number;
    credits_7d: number;
  };
  byKind: { kind: string; n: number; cost: number; failed: number }[];
  byModel: { model: string; role: string; calls: number; cost: number; avg_ms: number }[];
  latency: { kind: string; p50: number; p95: number }[];
  errors: { id: number; kind: string; error: string; created_at: string; solve_id: string | null; email: string | null }[];
  students: { total: number; active: number; credits_outstanding: number };
  daily: { day: string; requests: number; cost: number }[];
  tryFirst: { try_first: number; gave_up: number; hint_used: number; attempted: number; first_try_correct: number };
  live: { id: number; kind: string; email: string; stage: string; elapsedMs: number }[];
}

const KIND_LABEL: Record<string, string> = { solve: "Solves", tutor: "Doubts", practice: "Practice sets", attempt: "Try-first checks", live: "Live tutor" };

export default function AdminOverview() {
  const { data, error, reload } = useAdmin<Overview>("/api/admin/stats", 10_000);

  if (!data) {
    return (
      <>
        <PageTitle title="Overview" />
        <ErrorNote error={error} retry={reload} />
        {!error ? <p className="eyebrow pulsing">Loading</p> : null}
      </>
    );
  }

  const t = data.totals;
  const lat = Object.fromEntries(data.latency.map((l) => [l.kind, l]));
  const maxDay = Math.max(0.0001, ...data.daily.map((d) => d.cost));

  return (
    <>
      <PageTitle title="Overview" sub="Refreshes every 10 seconds while this tab is open." />
      <ErrorNote error={error} retry={reload} />

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Spend · 24h" value={usd(t.spend_24h, 3)} sub={`${usd(t.spend_7d, 2)} this week`} />
        <Stat label="Requests · 24h" value={t.requests_24h} sub={`${t.requests_7d} this week`} />
        <Stat
          label="Failures · 24h"
          value={t.failed_24h}
          tone={t.failed_24h > 0 ? "mark" : undefined}
          sub={`${pct(t.failed_7d, t.requests_7d)} of requests this week`}
        />
        <Stat label="Active students · 24h" value={t.active_24h} sub={`${t.active_7d} this week · ${data.students.active} accounts`} />
        <Stat label="Credits used · 24h" value={t.credits_24h} sub={`${t.credits_7d} this week`} />
        <Stat label="Credits outstanding" value={data.students.credits_outstanding} sub="held by all students" />
        <Stat label="Solve time p50 / p95" value={secs(lat.solve?.p50)} sub={`p95 ${secs(lat.solve?.p95)}`} />
        <Stat
          label="Running now"
          value={data.live.length}
          tone={data.live.length > 0 ? "work" : undefined}
          sub="on this server"
        />
      </div>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Running now">
          <Table head={["Student", "Kind", "Stage", "Elapsed"]} empty="Nothing in flight.">
            {data.live.map((r) => (
              <tr key={r.id}>
                <td className={td}>{r.email}</td>
                <td className={td}>{r.kind}</td>
                <td className={td}>
                  <span className="pulsing">{r.stage}</span>
                </td>
                <td className={tdNum}>{secs(r.elapsedMs)}</td>
              </tr>
            ))}
          </Table>
        </Section>

        <Section title="Daily spend · 14 days">
          <div className="flex h-36 items-end gap-1 rounded-lg border border-rule bg-card px-3 pb-6 pt-3">
            {data.daily.length === 0 ? (
              <p className="m-auto font-sans text-sm text-ink-2">No usage yet.</p>
            ) : (
              data.daily.map((d) => (
                <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end">
                  <div
                    className="w-full rounded-t-sm bg-work/70 transition-colors group-hover:bg-work"
                    style={{ height: `${Math.max(2, (d.cost / maxDay) * 100)}%` }}
                    title={`${d.day}: ${usd(d.cost, 3)} · ${d.requests} requests`}
                  />
                  <span className="absolute -bottom-5 left-1/2 -translate-x-1/2 font-mono text-[0.5625rem] text-ink-2">
                    {d.day.slice(8)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Section>

        <Section title="By kind · 7 days">
          <Table head={["Kind", "Requests", "Failed", "Spend", "p50", "p95"]}>
            {data.byKind.map((k) => (
              <tr key={k.kind}>
                <td className={td}>{KIND_LABEL[k.kind] ?? k.kind}</td>
                <td className={tdNum}>{k.n}</td>
                <td className={tdNum}>{k.failed ? <span className="text-mark">{k.failed}</span> : 0}</td>
                <td className={tdNum}>{usd(k.cost, 3)}</td>
                <td className={tdNum}>{secs(lat[k.kind]?.p50)}</td>
                <td className={tdNum}>{secs(lat[k.kind]?.p95)}</td>
              </tr>
            ))}
          </Table>
        </Section>

        <Section title="Try-first · 7 days">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Chosen" value={data.tryFirst.try_first} />
            <Stat label="Attempted" value={data.tryFirst.attempted} sub={pct(data.tryFirst.attempted, data.tryFirst.try_first)} />
            <Stat
              label="Right first try"
              value={data.tryFirst.first_try_correct}
              tone="work"
              sub={pct(data.tryFirst.first_try_correct, data.tryFirst.attempted)}
            />
            <Stat label="Gave up" value={data.tryFirst.gave_up} sub={`${data.tryFirst.hint_used} used the hint`} />
          </div>
        </Section>

        <Section title="Models · 7 days">
          <Table head={["Model", "Role", "Calls", "Spend", "Avg time"]}>
            {data.byModel.map((m) => (
              <tr key={`${m.model}-${m.role}`}>
                <td className={`${td} font-mono text-xs`}>{m.model}</td>
                <td className={td}>{m.role}</td>
                <td className={tdNum}>{m.calls}</td>
                <td className={tdNum}>{usd(m.cost, 3)}</td>
                <td className={tdNum}>{secs(m.avg_ms)}</td>
              </tr>
            ))}
          </Table>
        </Section>

        <Section title="Recent failures" action={<Link href="/admin/usage?status=failed" className="font-sans text-xs text-work hover:underline">All failures</Link>}>
          <Table head={["When", "Student", "Kind", "Error"]} empty="No failures. Nice.">
            {data.errors.map((e) => (
              <tr key={e.id}>
                <td className={`${td} whitespace-nowrap text-ink-2`}>{ago(e.created_at)}</td>
                <td className={td}>{e.email ?? "—"}</td>
                <td className={td}>
                  <Badge tone="mark">{e.kind}</Badge>
                </td>
                <td className={`${td} max-w-xs truncate text-ink-2`} title={e.error}>
                  {e.solve_id ? (
                    <Link href={`/admin/solves/${e.solve_id}`} className="text-work hover:underline">
                      {e.error || "open"}
                    </Link>
                  ) : (
                    e.error
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </Section>
      </div>
    </>
  );
}
