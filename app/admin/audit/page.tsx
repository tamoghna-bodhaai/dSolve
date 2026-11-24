"use client";

import { ErrorNote, PageTitle, Table, td, useAdmin, when } from "@/components/admin/kit";

interface Row {
  id: number;
  actor: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  ip: string;
  created_at: string;
}

const describe = (r: Row) => {
  const d = r.detail ?? {};
  switch (r.action) {
    case "student.credits":
      return `${Number(d.delta) > 0 ? "+" : ""}${d.delta} credits (${d.reason}) → ${d.balance}`;
    case "student.create":
      return `created with ${d.credits} credits`;
    case "settings.update":
      return Object.entries(d)
        .map(([k, v]) => `${k.replace(/^DSOLVE_/, "")} = ${v === "" ? "default" : v}`)
        .join(", ");
    default:
      return Object.keys(d).length ? JSON.stringify(d) : "";
  }
};

export default function AuditPage() {
  const { data, error, reload } = useAdmin<{ audit: Row[] }>("/api/admin/audit");
  return (
    <>
      <PageTitle title="Audit log" sub="Every admin action, newest first. Read-only." />
      <ErrorNote error={error} retry={reload} />
      <Table head={["When", "Action", "Target", "Detail", "IP"]} empty="No admin actions yet.">
        {(data?.audit ?? []).map((r) => (
          <tr key={r.id}>
            <td className={`${td} whitespace-nowrap text-ink-2`}>{when(r.created_at)}</td>
            <td className={`${td} font-mono text-xs`}>{r.action}</td>
            <td className={td}>{r.target}</td>
            <td className={`${td} text-ink-2`}>{describe(r)}</td>
            <td className={`${td} font-mono text-xs text-ink-2`}>{r.ip}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
