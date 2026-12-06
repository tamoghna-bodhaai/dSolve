"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, ErrorNote, PageTitle, Table, btnGhostCls, inputCls, secs, td, tdNum, usd, useAdmin, when } from "@/components/admin/kit";
import type { CallRecord } from "@/lib/budget";

interface Row {
  id: number;
  kind: string;
  solve_id: string | null;
  credits: number;
  cost_usd: number;
  ms: number;
  status: string;
  error: string;
  ip: string;
  created_at: string;
  calls: CallRecord[];
  email: string | null;
}

export default function UsagePage() {
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [email, setEmail] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    // Deep link from the overview: /admin/usage?status=failed
    const p = new URLSearchParams(location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after hydration
    setStatus(p.get("status") ?? "");
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(email), 250);
    return () => clearTimeout(id);
  }, [email]);

  const qs = `kind=${kind}&status=${status}&email=${encodeURIComponent(debounced)}`;
  const { data, error, reload } = useAdmin<{ usage: Row[] }>(`/api/admin/usage?${qs}&limit=200`, 15_000);
  const rows = data?.usage ?? [];
  const sum = rows.reduce((a, r) => ({ cost: a.cost + r.cost_usd, credits: a.credits + r.credits }), { cost: 0, credits: 0 });

  return (
    <>
      <PageTitle
        title="Usage"
        sub="One row per request. Failures are kept with their error, refusals (out of credits) too."
        action={
          <a href={`/api/admin/usage?${qs}&format=csv`} className={btnGhostCls}>
            Download CSV
          </a>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Student email" aria-label="Filter by student" className={`${inputCls} w-56`} />
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind" className={inputCls}>
          <option value="">All kinds</option>
          <option value="solve">Solves</option>
          <option value="tutor">Doubts</option>
          <option value="practice">Practice</option>
          <option value="attempt">Try-first checks</option>
          <option value="live">Live tutor</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className={inputCls}>
          <option value="">Any status</option>
          <option value="ok">OK</option>
          <option value="failed">Failed</option>
          <option value="refused">Refused</option>
        </select>
        <span className="ml-auto font-mono text-xs text-ink-2">
          {rows.length} rows · {usd(sum.cost, 3)} · {sum.credits} credits
        </span>
      </div>
      <ErrorNote error={error} retry={reload} />
      <Table head={["When", "Student", "Kind", "Status", "Credits", "Cost", "Time", "Calls", "Detail"]}>
        {rows.flatMap((r) => {
          const main = (
            <tr key={r.id} className="cursor-pointer hover:bg-paper" onClick={() => setOpen(open === r.id ? null : r.id)}>
              <td className={`${td} whitespace-nowrap text-ink-2`}>{when(r.created_at)}</td>
              <td className={`${td} max-w-[12rem] truncate`}>{r.email ?? "—"}</td>
              <td className={td}>{r.kind}</td>
              <td className={td}>
                <Badge tone={r.status === "ok" ? "ok" : "mark"}>{r.status}</Badge>
              </td>
              <td className={tdNum}>{r.credits}</td>
              <td className={tdNum}>{usd(r.cost_usd)}</td>
              <td className={tdNum}>{secs(r.ms)}</td>
              <td className={tdNum}>{r.calls?.length ?? 0}</td>
              <td className={`${td} max-w-[16rem] truncate text-ink-2`} title={r.error}>
                {r.solve_id ? (
                  <Link href={`/admin/solves/${r.solve_id}`} onClick={(e) => e.stopPropagation()} className="text-work hover:underline">
                    {r.error || "open solve"}
                  </Link>
                ) : (
                  r.error
                )}
              </td>
            </tr>
          );
          if (open !== r.id) return [main];
          return [
            main,
            <tr key={`${r.id}-calls`} className="bg-paper">
              <td colSpan={9} className="px-3 py-2">
                {r.calls?.length ? (
                  <ul className="flex flex-col gap-0.5 font-mono text-[0.6875rem] text-ink-2">
                    {r.calls.map((c, i) => (
                      <li key={i}>
                        {c.role.padEnd(8)} {c.model} · {c.inputTokens ?? "?"}→{c.outputTokens ?? "?"} tok · {usd(c.cost)} · {secs(c.ms)}
                        {c.failed ? <span className="text-mark"> · {c.failed}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="font-sans text-xs text-ink-2">No model calls. IP {r.ip || "—"}</span>
                )}
              </td>
            </tr>,
          ];
        })}
      </Table>
    </>
  );
}
