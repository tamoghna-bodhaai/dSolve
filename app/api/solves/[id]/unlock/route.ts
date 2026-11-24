import { requireUser } from "@/lib/auth";
import { HttpError, handle, json, readJson } from "@/lib/http";
import { getSolve, markSolve } from "@/lib/solves";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Try-first escape hatches. "hint" records that the hint was used (the hint
 * itself — the approach — is already in the redacted record). "give-up"
 * unlocks the full solution.
 */
export const POST = handle(async (req, { params }: Ctx) => {
  const s = await requireUser(req);
  const { id } = await params;
  const { action } = await readJson<{ action?: unknown }>(req, 1024);
  if (action !== "hint" && action !== "give-up") throw new HttpError(400, "Unknown action.");
  const ok = await markSolve(s.userId, id, action === "hint" ? { hintUsed: true } : { unlock: true, gaveUp: true });
  if (!ok) throw new HttpError(404, "Not found.");
  return json({ solve: await getSolve(s.userId, id) });
});
