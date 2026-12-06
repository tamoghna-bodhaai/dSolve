import { requireUser } from "@/lib/auth";
import { HttpError, handle, json, readJson } from "@/lib/http";
import { feedAnswer, offerFeed } from "@/lib/live-session";

/** The laptop asks the session's phone for its video... */
export const POST = handle(async (req) => {
  const user = await requireUser(req);
  const { solveId, id, sdp } = await readJson<Record<string, unknown>>(req, 64 * 1024);
  if (typeof solveId !== "string" || typeof id !== "string" || id.length > 64 || typeof sdp !== "string") throw new HttpError(400, "The request was malformed.");
  if (!(await offerFeed(user.userId, solveId, id, sdp))) throw new HttpError(404, "Not found.");
  return json({ ok: true });
});

/** ...and waits here for the phone's reply. */
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  const q = new URL(req.url).searchParams;
  return json({ answer: await feedAnswer(user.userId, q.get("solveId") ?? "", q.get("id") ?? "") });
});
