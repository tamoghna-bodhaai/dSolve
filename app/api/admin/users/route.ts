import { z } from "zod";
import { createStudent, listStudents } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { HttpError, handle, ipOf, json, readJson } from "@/lib/http";

export const GET = handle(async (req) => {
  await requireAdmin(req);
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return json({ students: await listStudents(q) });
});

const CreateSchema = z.object({
  email: z.string().max(200),
  credits: z.number().int().min(0).max(100_000),
  note: z.string().max(200).default(""),
});

/** Creates a student. The response is the only time the code is ever shown. */
export const POST = handle(async (req) => {
  const admin = await requireAdmin(req);
  const parsed = CreateSchema.safeParse(await readJson(req, 4096));
  if (!parsed.success) throw new HttpError(400, "Email and a whole number of credits are required.");
  return json(await createStudent(parsed.data, admin.email, ipOf(req)), 201);
});
