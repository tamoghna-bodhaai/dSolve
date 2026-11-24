import { requireUser } from "@/lib/auth";
import { HttpError, handle, json, readJson } from "@/lib/http";
import { SolvePatchSchema, deleteSolve, getSolve, patchSolve } from "@/lib/solves";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (req, { params }: Ctx) => {
  const s = await requireUser(req);
  const solve = await getSolve(s.userId, (await params).id);
  if (!solve) throw new HttpError(404, "Not found.");
  return json({ solve });
});

export const PATCH = handle(async (req, { params }: Ctx) => {
  const s = await requireUser(req);
  const parsed = SolvePatchSchema.safeParse(await readJson(req, 1024 * 1024));
  if (!parsed.success) throw new HttpError(400, "The request was malformed.");
  if (!(await patchSolve(s.userId, (await params).id, parsed.data))) throw new HttpError(404, "Not found.");
  return json({ ok: true });
});

export const DELETE = handle(async (req, { params }: Ctx) => {
  const s = await requireUser(req);
  if (!(await deleteSolve(s.userId, (await params).id))) throw new HttpError(404, "Not found.");
  return json({ ok: true });
});
