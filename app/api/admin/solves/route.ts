import { listAllSolves } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, json } from "@/lib/http";

export const GET = handle(async (req) => {
  await requireAdmin(req);
  const p = new URL(req.url).searchParams;
  const solves = await listAllSolves({
    email: p.get("email") ?? "",
    userId: p.get("user") ?? "",
    subject: p.get("subject") ?? "",
    status: p.get("status") ?? "",
    before: p.get("before") ?? "",
    limit: Number(p.get("limit") ?? 100),
  });
  return json({ solves });
});
