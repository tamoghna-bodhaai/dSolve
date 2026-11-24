import { listAudit } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, json } from "@/lib/http";

export const GET = handle(async (req) => {
  await requireAdmin(req);
  return json({ audit: await listAudit(300) });
});
