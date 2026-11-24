import { listUsage } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, json } from "@/lib/http";

const csvCell = (v: unknown) => {
  const s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const GET = handle(async (req) => {
  await requireAdmin(req);
  const p = new URL(req.url).searchParams;
  const rows = await listUsage({
    kind: p.get("kind") ?? "",
    status: p.get("status") ?? "",
    email: p.get("email") ?? "",
    before: Number(p.get("before") ?? 0),
    limit: Number(p.get("limit") ?? (p.get("format") === "csv" ? 1000 : 100)),
  });
  if (p.get("format") === "csv") {
    const cols = ["id", "created_at", "email", "kind", "status", "credits", "cost_usd", "ms", "solve_id", "error", "ip"] as const;
    const body = [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
    return new Response(body, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="dsolve-usage-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  }
  return json({ usage: rows });
});
