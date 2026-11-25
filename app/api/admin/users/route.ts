import { listStudents } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, json } from "@/lib/http";

export const GET = handle(async (req) => {
  await requireAdmin(req);
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return json({ students: await listStudents(q) });
});
