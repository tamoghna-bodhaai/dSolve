import { z } from "zod";
import { audit } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { HttpError, handle, ipOf, json, readJson } from "@/lib/http";
import { listSettings, saveSettings } from "@/lib/settings";

export const GET = handle(async (req) => {
  await requireAdmin(req);
  return json(await listSettings());
});

/** A batch of edits; "" resets a key to its env/default. All-or-nothing. */
export const PUT = handle(async (req) => {
  const admin = await requireAdmin(req);
  // The model catalogue travels as one JSON value, so allow it room.
  const parsed = z
    .object({ edits: z.record(z.string().max(64), z.string().max(60_000)) })
    .safeParse(await readJson(req, 128 * 1024));
  if (!parsed.success) throw new HttpError(400, "The request was malformed.");
  const r = await saveSettings(parsed.data.edits, admin.email);
  if (!r.ok) return json({ error: "Some values aren't valid.", errors: r.errors }, 400);
  await audit(admin.email, "settings.update", "", parsed.data.edits, ipOf(req));
  return json(await listSettings());
});
