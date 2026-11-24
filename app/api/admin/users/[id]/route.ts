import { z } from "zod";
import { deleteStudent, studentDetail, updateStudent } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { HttpError, handle, ipOf, json, readJson } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (req, { params }: Ctx) => {
  await requireAdmin(req);
  const detail = await studentDetail((await params).id);
  if (!detail) throw new HttpError(404, "No such student.");
  return json(detail);
});

const PatchSchema = z.object({
  status: z.enum(["active", "disabled"]).optional(),
  note: z.string().max(200).optional(),
  creditDelta: z.number().int().min(-100_000).max(100_000).optional(),
  reason: z.string().max(120).optional(),
  revokeSessions: z.boolean().optional(),
});

export const PATCH = handle(async (req, { params }: Ctx) => {
  const admin = await requireAdmin(req);
  const parsed = PatchSchema.safeParse(await readJson(req, 4096));
  if (!parsed.success) throw new HttpError(400, "The request was malformed.");
  const { id } = await params;
  await updateStudent(id, parsed.data, admin.email, ipOf(req));
  return json(await studentDetail(id));
});

export const DELETE = handle(async (req, { params }: Ctx) => {
  const admin = await requireAdmin(req);
  await deleteStudent((await params).id, admin.email, ipOf(req));
  return json({ ok: true });
});
