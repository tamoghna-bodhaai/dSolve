import { solveDetail } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { HttpError, handle, json } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Everything about one solve, unredacted — including a try-first solve still locked for the student. */
export const GET = handle(async (req, { params }: Ctx) => {
  await requireAdmin(req);
  const detail = await solveDetail((await params).id);
  if (!detail) throw new HttpError(404, "No such solve.");
  return json(detail);
});
