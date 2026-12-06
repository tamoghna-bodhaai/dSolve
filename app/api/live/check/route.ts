import { requireUser } from "@/lib/auth";
import { HttpError, handle, json, readJson } from "@/lib/http";
import { checkPage } from "@/lib/live-route";
import { take } from "@/lib/ratelimit";

/** One picture of the student's page, from the camera on the device they are signed in on. */
export const maxDuration = 120;

export const POST = handle(async (req) => {
  const user = await requireUser(req);
  const limit = take(`live:${user.userId}`);
  if (!limit.ok) throw new HttpError(429, `Too many requests. Try again in ${limit.retryAfter}s.`);
  const body = await readJson<{ solveId?: unknown; image?: unknown }>(req, 8 * 1024 * 1024);
  return json(await checkPage(req, user, body.solveId, body.image));
});
