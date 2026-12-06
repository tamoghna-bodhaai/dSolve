import { InsufficientCreditsError, balanceOf, priceOf } from "@/lib/credits";
import { requireUser } from "@/lib/auth";
import { HttpError, handle, json, readJson } from "@/lib/http";
import { liveContext, liveError, logLive } from "@/lib/live-route";
import { extendSession, getSession, openSession, viewOf } from "@/lib/live-session";

/** Where the session stands now. Polled while a phone is doing the watching. */
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  const session = await getSession(user.userId, new URL(req.url).searchParams.get("solveId") ?? "");
  if (!session) throw new HttpError(404, "Not found.");
  // The phone's first readable picture takes the credits, so this screen has to hear about it.
  return json({ live: viewOf(session), balance: await balanceOf(user.userId) });
});

/**
 * Opens (or reopens) the live session for a locked question. Opening is free:
 * credits are taken on the first readable check or hint. `continue` buys more checking
 * once a session has reached its spend cap.
 */
export const POST = handle(async (req) => {
  const body = await readJson<{ solveId?: unknown; action?: unknown }>(req, 1024);
  const { user, solveId } = await liveContext(req, body.solveId, "study");
  let session = await openSession(user.userId, solveId);

  if (body.action === "continue") {
    if (!session.paid) throw new HttpError(409, "dSolve couldn't read your page in this session. Upload a photo of your working instead.");
    const started = Date.now();
    try {
      const r = await extendSession(user.userId, solveId);
      if (r.ok) await logLive(req, user.userId, solveId, started, { credits: r.charged });
      session = (await getSession(user.userId, solveId)) ?? session;
      return json({ live: viewOf(session), balance: r.balance });
    } catch (err) {
      throw liveError(err, "Couldn't continue the session. You haven't been charged — try again.");
    }
  }

  if (!session.paid) {
    const price = priceOf("live");
    const balance = await balanceOf(user.userId);
    if (balance < price) throw new HttpError(402, new InsufficientCreditsError(price, balance).message);
  }
  return json({ live: viewOf(session) });
});
