"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Badge,
  CodeReveal,
  ErrorNote,
  PageTitle,
  Table,
  adminFetch,
  ago,
  btnCls,
  btnGhostCls,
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
  locked_until: string | null;
  is_locked: boolean;
  solves: number;
  spent_usd: number;
  last_active: string | null;
}

interface SettingView {
  key: string;
  value: string;
}

export default function StudentsPage() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(id);
  }, [q]);

  const { data, error, reload } = useAdmin<{ students: Student[] }>(`/api/admin/users?q=${encodeURIComponent(debounced)}`);
  const settings = useAdmin<{ settings: SettingView[] }>("/api/admin/settings");
  const defaultCredits = settings.data?.settings.find((s) => s.key === "DSOLVE_DEFAULT_CREDITS")?.value ?? "20";

  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<{ email: string; code: string } | null>(null);

  return (
    <>
      <PageTitle
        title="Students"
        sub={data ? `${data.students.length} account${data.students.length === 1 ? "" : "s"}` : undefined}
        action={
          !creating ? (
            <button type="button" className={btnCls} onClick={() => setCreating(true)}>
              Add student
            </button>
          ) : null
        }
      />

      {revealed ? (
        <div className="mb-6">
          <CodeReveal {...revealed} onClose={() => setRevealed(null)} />
        </div>
      ) : null}

      {creating ? (
        <CreateForm
          defaultCredits={defaultCredits}
          onCancel={() => setCreating(false)}
          onCreated={(r) => {
            setCreating(false);
            setRevealed(r);
            void reload();
          }}
        />
      ) : null}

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

      <Table head={["Email", "Status", "Credits", "Solves", "Spend", "Last active", "Note"]} empty={debounced ? "No match." : "No students yet. Add the first one."}>
        {(data?.students ?? []).map((s) => {
          const locked = s.is_locked;
          return (
            <tr key={s.id} className="hover:bg-paper">
              <td className={td}>
                <Link href={`/admin/students/${s.id}`} className="font-medium text-work hover:underline">
                  {s.email}
                </Link>
              </td>
              <td className={td}>
                {s.status === "disabled" ? <Badge tone="mark">paused</Badge> : locked ? <Badge tone="mark">locked out</Badge> : <Badge tone="ok">active</Badge>}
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

function CreateForm({
  defaultCredits,
  onCancel,
  onCreated,
}: {
  defaultCredits: string;
  onCancel: () => void;
  onCreated: (r: { email: string; code: string }) => void;
}) {
  const [email, setEmail] = useState("");
  const [credits, setCredits] = useState(defaultCredits);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await adminFetch<{ email: string; code: string }>("/api/admin/users", {
        method: "POST",
        body: JSON.stringify({ email, credits: Number(credits), note }),
      });
      onCreated(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="rise mb-6 rounded-lg border border-rule bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="eyebrow mb-3">New student</p>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr]">
        <label className="flex flex-col gap-1">
          <span className="font-sans text-xs text-ink-2">Email</span>
          <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="student@school.in" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-sans text-xs text-ink-2">Starting credits</span>
          <input type="number" min={0} required value={credits} onChange={(e) => setCredits(e.target.value)} className={`${inputCls} font-mono`} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-sans text-xs text-ink-2">Note (optional)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Class 11-B, JEE batch" maxLength={200} />
        </label>
      </div>
      {error ? <p className="mt-3 font-sans text-sm text-mark">{error}</p> : null}
      <div className="mt-4 flex items-center gap-2">
        <button type="submit" className={btnCls} disabled={busy || !email}>
          {busy ? "Creating…" : "Create and show code"}
        </button>
        <button type="button" className={btnGhostCls} onClick={onCancel}>
          Cancel
        </button>
        <p className="ml-auto hidden font-sans text-xs text-ink-2 sm:block">A 5-digit code is generated for you.</p>
      </div>
    </form>
  );
}
