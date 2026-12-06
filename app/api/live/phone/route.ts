import { HttpError, handle, json, readJson } from "@/lib/http";
import { checkPage } from "@/lib/live-route";
import { answerFeed, getSession, pendingFeed, phoneOwner, viewOf } from "@/lib/live-session";
import { take } from "@/lib/ratelimit";

/**
 * A phone acting as a session's camera. Its code stands in for a sign-in and
 * opens only this: send a picture, learn where the marks stand. Without an
 * image the request just says the phone is still there, and swaps the details
 * that let its video reach the laptop directly.
 */
export const maxDuration = 120;

export const POST = handle(async (req) => {
  const body = await readJson<{ code?: unknown; image?: unknown; feed?: { id?: unknown; sdp?: unknown } }>(req, 8 * 1024 * 1024);
  const owner = await phoneOwner(body.code);
  if (!owner) throw new HttpError(404, "This link has expired. Scan the code on your other screen again.");

  if (typeof body.feed?.id === "string" && typeof body.feed.sdp === "string") {
    await answerFeed(owner.solveId, body.feed.id, body.feed.sdp);
  }

  let live;
  if (body.image === undefined) {
    const session = await getSession(owner.userId, owner.solveId);
    if (!session) throw new HttpError(404, "This session has ended.");
    live = viewOf(session);
  } else {
    const limit = take(`live:${owner.userId}`);
    if (!limit.ok) throw new HttpError(429, `Too many requests. Try again in ${limit.retryAfter}s.`);
    live = (await checkPage(req, owner, owner.solveId, body.image)).live;
  }
  const { wrong, unsure, page, done, exhausted } = live;
  return json({ wrong, unsure, page, done, exhausted, count: live.lines.length, feed: await pendingFeed(owner.solveId) });
});
