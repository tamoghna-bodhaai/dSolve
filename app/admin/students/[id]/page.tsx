"use client";

import Link from "next/link";
import { use, useState } from "react";
import {
  Badge,
  CodeReveal,
  ErrorNote,
  PageTitle,
  Section,
  Stat,
  Table,
  adminFetch,
  ago,
  btnCls,
  btnDangerCls,
  btnGhostCls,
  inputCls,
  secs,
  td,
  tdNum,
  usd,
  useAdmin,
  when,
} from "@/components/admin/kit";
import { useRouter } from "next/navigation";

interface Detail {
  student: {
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
  };
  ledger: { delta: number; balance_after: number; reason: string; ref: string; actor: string; created_at: string }[];
  usage: { id: number; kind: string; solve_id: string | null; credits: number; cost_usd: number; ms: number; status: string; error: string; created_at: string }[];
  sessions: { n: number; latest: string | null };
}

interface SolveRow {
  id: string;
  created_at: string;
  topic: string | null;
  subject: string | null;
  status: string;
  try_first: boolean;
  locked: boolean;
  credits: number;
  cost_usd: number;
}

export default function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data, error, reload, setData } = useAdmin<Detail>(`/api/admin/users/${id}`);
  const solves = useAdmin<{ solves: SolveRow[] }>(`/api/admin/solves?user=${id}&limit=50`);
  const [revealed, setRevealed] = useState<{ email: string; code: string } | null>(null);
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      setData(await adminFetch<Detail>(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(body) }));
      return true;
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return (
      <>
        <ErrorNote error={error} retry={reload} />
        {!error ? <p className="eyebrow pulsing">Loading</p> : null}
      </>
    );
  }

  const s = data.student;
  const locked = s.is_locked;
  const n = Number(delta);
  const validDelta = Number.isInteger(n) && n !== 0;

  return (
    <>
      <p className="mb-2 font-sans text-xs">
        <Link href="/admin/students" className="text-work hover:underline">
          ← Students
        </Link>
      </p>
      <PageTitle
        title={s.email}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            {s.status === "disabled" ? <Badge tone="mark">paused</Badge> : <Badge tone="ok">active</Badge>}
            {locked ? <Badge tone="mark">locked out until {when(s.locked_until)}</Badge> : null}
            <span>
              Added {when(s.created_at)} · last sign-in {ago(s.last_login_at)} · {data.sessions.n} live session{data.sessions.n === 1 ? "" : "s"}
            </span>
          </span>
        }
      />

      {revealed ? (
        <div className="mb-6">
          <CodeReveal {...revealed} onClose={() => setRevealed(null)} />
        </div>
      ) : null}

      <div className="mb-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Credits" value={s.credits} tone={s.credits === 0 ? "mark" : undefined} />
        <Stat label="Solves" value={s.solves} />
        <Stat label="Spend (all time)" value={usd(s.spent_usd, 3)} />
        <Stat label="Last active" value={<span className="text-base">{ago(s.last_active)}</span>} />
      </div>

      <div className="mb-8 grid gap-4 lg:grid-cols-2">
        <form
          className="rounded-lg border border-rule bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!validDelta) return;
            void patch({ creditDelta: n, reason }).then((ok) => {
              if (ok) {
                setDelta("");
                setReason("");
              }
            });
          }}
        >
          <p className="eyebrow mb-3">Adjust credits</p>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {[5, 10, 25, 50].map((v) => (
              <button key={v} type="button" className={btnGhostCls} onClick={() => setDelta(String(v))}>
                +{v}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="number"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
              placeholder="+10 or -5"
              aria-label="Credit change"
              className={`${inputCls} w-28 font-mono`}
            />
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (shown in the ledger)" className={`${inputCls} min-w-0 flex-1`} maxLength={120} />
            <button type="submit" className={btnCls} disabled={!validDelta || busy}>
              {validDelta ? (n > 0 ? `Add ${n}` : `Remove ${-n}`) : "Apply"}
            </button>
          </div>
          {validDelta ? (
            <p className="mt-2 font-sans text-xs text-ink-2">
              New balance: <span className="font-mono text-ink">{Math.max(0, s.credits + n)}</span>
            </p>
          ) : null}
        </form>

        <div className="rounded-lg border border-rule bg-card p-4">
          <p className="eyebrow mb-3">Access</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnGhostCls}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  setRevealed(await adminFetch(`/api/admin/users/${id}/reset-code`, { method: "POST" }));
                  void reload();
                } catch (e) {
                  setActionError(e instanceof Error ? e.message : "Failed.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {locked ? "Unlock & issue new code" : "Issue new code"}
            </button>
            <button type="button" className={btnGhostCls} disabled={busy || data.sessions.n === 0} onClick={() => void patch({ revokeSessions: true })}>
              Sign out everywhere
            </button>
            {s.status === "active" ? (
              <button type="button" className={btnDangerCls} disabled={busy} onClick={() => void patch({ status: "disabled" })}>
                Pause account
              </button>
            ) : (
              <button type="button" className={btnGhostCls} disabled={busy} onClick={() => void patch({ status: "active" })}>
                Re-activate
              </button>
            )}
            {confirmDelete ? (
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  className="rounded-md bg-mark px-2.5 py-1.5 font-sans text-xs font-medium text-on-mark"
                  onClick={async () => {
                    await adminFetch(`/api/admin/users/${id}`, { method: "DELETE" });
                    router.push("/admin/students");
                  }}
                >
                  Delete student and all their solves
                </button>
                <button type="button" className="font-sans text-xs text-ink-2" onClick={() => setConfirmDelete(false)}>
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" className={btnDangerCls} onClick={() => setConfirmDelete(true)}>
                Delete…
              </button>
            )}
          </div>
          <label className="mt-4 flex flex-col gap-1">
            <span className="font-sans text-xs text-ink-2">Note</span>
            <input
              defaultValue={s.note}
              maxLength={200}
              onBlur={(e) => {
                if (e.target.value !== s.note) void patch({ note: e.target.value });
              }}
              className={inputCls}
              placeholder="Class, batch, anything useful"
            />
          </label>
          <p className="mt-3 font-sans text-xs text-ink-2">
            A new code signs the student out of every device and clears a lock-out. The old code stops working at once.
          </p>
        </div>
      </div>
      {actionError ? <ErrorNote error={actionError} /> : null}

      <Section title="Solves">
        <Table head={["When", "Topic", "Subject", "Status", "Credits", "Cost"]} empty="No solves yet.">
          {(solves.data?.solves ?? []).map((r) => (
            <tr key={r.id} className="hover:bg-paper">
              <td className={`${td} whitespace-nowrap`}>
                <Link href={`/admin/solves/${r.id}`} className="text-work hover:underline">
                  {when(r.created_at)}
                </Link>
              </td>
              <td className={td}>{r.topic ?? "—"}</td>
              <td className={td}>{r.subject ?? "—"}</td>
              <td className={td}>
                <span className="flex gap-1">
                  <Badge tone={r.status === "ok" ? "ok" : "mark"}>{r.status}</Badge>
                  {r.try_first ? <Badge tone="work">{r.locked ? "try-first · locked" : "try-first"}</Badge> : null}
                </span>
              </td>
              <td className={tdNum}>{r.credits}</td>
              <td className={tdNum}>{usd(r.cost_usd)}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Credit ledger">
          <Table head={["When", "Change", "Balance", "Reason", "By"]}>
            {data.ledger.map((l, i) => (
              <tr key={i}>
                <td className={`${td} whitespace-nowrap text-ink-2`}>{when(l.created_at)}</td>
                <td className={`${tdNum} ${l.delta < 0 ? "text-mark" : "text-work"}`}>{l.delta > 0 ? `+${l.delta}` : l.delta}</td>
                <td className={tdNum}>{l.balance_after}</td>
                <td className={td}>
                  {l.reason}
                  {l.ref && !l.reason.startsWith("charge") && !l.reason.startsWith("refund") ? <span className="text-ink-2"> · {l.ref}</span> : null}
                </td>
                <td className={`${td} text-ink-2`}>{l.actor}</td>
              </tr>
            ))}
          </Table>
        </Section>
        <Section title="Recent requests">
          <Table head={["When", "Kind", "Status", "Cost", "Time"]}>
            {data.usage.map((u) => (
              <tr key={u.id}>
                <td className={`${td} whitespace-nowrap text-ink-2`}>{when(u.created_at)}</td>
                <td className={td}>{u.kind}</td>
                <td className={td} title={u.error}>
                  <Badge tone={u.status === "ok" ? "ok" : "mark"}>{u.status}</Badge>
                </td>
                <td className={tdNum}>{usd(u.cost_usd)}</td>
                <td className={tdNum}>{secs(u.ms)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      </div>
    </>
  );
}
