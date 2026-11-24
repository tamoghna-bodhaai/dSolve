import { requireUser } from "@/lib/auth";
import { handle, json } from "@/lib/http";
import { deleteAllSolves, listSolves } from "@/lib/solves";

export const GET = handle(async (req) => {
  const s = await requireUser(req);
  const limit = Number(new URL(req.url).searchParams.get("limit") ?? 0);
  return json({ solves: await listSolves(s.userId, limit > 0 ? Math.min(limit, 500) : 500) });
});

export const DELETE = handle(async (req) => {
  const s = await requireUser(req);
  return json({ deleted: await deleteAllSolves(s.userId) });
});
