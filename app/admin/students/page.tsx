"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Badge,
  ErrorNote,
  PageTitle,
  Table,
  ago,
  inputCls,
  td,
  tdNum,
  usd,
  useAdmin,
} from "@/components/admin/kit";

interface Student {
  id: string;
  email: string;
  credits: number;
  status: "active" | "disabled";
  note: string;
  created_at: string;
  last_login_at: string | null;
  solves: number;
  spent_usd: number;
  last_active: string | null;
}

export default function StudentsPage() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(id);
  }, [q]);

  const { data, error, reload } = useAdmin<{ students: Student[] }>(`/api/admin/users?q=${encodeURIComponent(debounced)}`);

  return (
    <>
      <PageTitle
        title="Students"
        sub={
          data
            ? `${data.students.length} account${data.students.length === 1 ? "" : "s"} · students sign up themselves and start with the sign-up credits set in Settings`
            : undefined
        }
      />

      <div className="mb-4">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search email or note"
          aria-label="Search students"
          className={`${inputCls} w-full sm:w-80`}
        />
      </div>

      <ErrorNote error={error} retry={reload} />

      <Table head={["Email", "Status", "Credits", "Solves", "Spend", "Last active", "Note"]} empty={debounced ? "No match." : "No students yet. They appear here after they first sign in."}>
        {(data?.students ?? []).map((s) => {
          return (
            <tr key={s.id} className="hover:bg-paper">
              <td className={td}>
                <Link href={`/admin/students/${s.id}`} className="font-medium text-work hover:underline">
                  {s.email}
                </Link>
              </td>
              <td className={td}>
                {s.status === "disabled" ? <Badge tone="mark">paused</Badge> : <Badge tone="ok">active</Badge>}
              </td>
              <td className={`${tdNum} ${s.credits === 0 ? "text-mark" : ""}`}>{s.credits}</td>
              <td className={tdNum}>{s.solves}</td>
              <td className={tdNum}>{usd(s.spent_usd, 3)}</td>
              <td className={`${td} whitespace-nowrap text-ink-2`}>{ago(s.last_active ?? s.last_login_at)}</td>
              <td className={`${td} max-w-[12rem] truncate text-ink-2`}>{s.note}</td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
