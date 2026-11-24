"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, ErrorNote, PageTitle, Table, inputCls, td, tdNum, usd, useAdmin, when } from "@/components/admin/kit";

interface Row {
  id: string;
  created_at: string;
  source: string;
  instruction: string;
  try_first: boolean;
  locked: boolean;
  status: string;
  tier: string | null;
  cost_usd: number;
  credits: number;
  subject: string | null;
  topic: string | null;
  question_type: string | null;
  final_answer: string | null;
  check_status: string | null;
  thumb: string | null;
  gave_up: boolean;
  email: string;
  attempts: number;
}

const SUBJECTS = ["", "mathematics", "physics", "chemistry", "other"];
const STATUSES = ["", "ok", "failed", "no-question"];

export default function SolvesPage() {
  const [email, setEmail] = useState("");
  const [debounced, setDebounced] = useState("");
  const [subject, setSubject] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(email), 250);
    return () => clearTimeout(id);
  }, [email]);

  const url = `/api/admin/solves?email=${encodeURIComponent(debounced)}&subject=${subject}&status=${status}&limit=200`;
  const { data, error, reload } = useAdmin<{ solves: Row[] }>(url);

  return (
    <>
      <PageTitle title="Solves" sub="Every question any student has sent, newest first. Open one to see everything the models did." />
      <div className="mb-4 flex flex-wrap gap-2">
        <input type="search" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Student email" aria-label="Filter by student" className={`${inputCls} w-64`} />
        <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" className={inputCls}>
          {SUBJECTS.map((s) => (
            <option key={s} value={s}>
              {s || "All subjects"}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className={inputCls}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s || "Any status"}
            </option>
          ))}
        </select>
      </div>
      <ErrorNote error={error} retry={reload} />
      <Table head={["", "When", "Student", "Topic", "Answer", "Flags", "Tier", "Credits", "Cost"]} empty="No solves match.">
        {(data?.solves ?? []).map((r) => (
          <tr key={r.id} className="hover:bg-paper">
            <td className="w-12 px-3 py-2">
              {r.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element -- stored data URL
                <img src={r.thumb} alt="" className="h-9 w-9 rounded border border-rule object-cover" />
              ) : (
                <span className="block h-9 w-9 rounded border border-dashed border-rule" />
              )}
            </td>
            <td className={`${td} whitespace-nowrap`}>
              <Link href={`/admin/solves/${r.id}`} className="text-work hover:underline">
                {when(r.created_at)}
              </Link>
            </td>
            <td className={`${td} max-w-[12rem] truncate`}>{r.email}</td>
            <td className={`${td} max-w-[14rem]`}>
              <span className="line-clamp-1">{r.topic ?? "—"}</span>
              <span className="font-mono text-[0.625rem] uppercase text-ink-2">
                {r.subject} · {r.question_type}
              </span>
            </td>
            <td className={`${td} max-w-[10rem] truncate font-mono text-xs`} title={r.final_answer ?? ""}>
              {r.final_answer || "—"}
            </td>
            <td className={td}>
              <span className="flex flex-wrap gap-1">
                {r.status !== "ok" ? <Badge tone="mark">{r.status}</Badge> : null}
                {r.check_status === "disagreed" ? <Badge tone="mark">check disagreed</Badge> : null}
                {r.check_status === "resolved" ? <Badge tone="work">re-solved</Badge> : null}
                {r.try_first ? <Badge tone="work">{r.locked ? "try-first · locked" : r.gave_up ? "try-first · gave up" : `try-first · ${r.attempts} att.`}</Badge> : null}
                {r.instruction ? <Badge>instr.</Badge> : null}
                {r.source !== "photo" ? <Badge>{r.source}</Badge> : null}
              </span>
            </td>
            <td className={td}>{r.tier ?? "—"}</td>
            <td className={tdNum}>{r.credits}</td>
            <td className={tdNum}>{usd(r.cost_usd)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
