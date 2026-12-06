import { HttpError, handle, json, readJson } from "@/lib/http";
import { begin } from "@/lib/inflight";
import { runLiveHint } from "@/lib/live";
import { liveContext, liveError, logLive } from "@/lib/live-route";
import { addTurn, getSession, isExhausted, payOnce, viewOf, walletFor } from "@/lib/live-session";
import { nudgeKey } from "@/lib/live-view";

/**
 * A hint, or an answer to the student's question, about the working so far.
 * With `nudge` the student hasn't asked: the tutor is stepping in, once per
 * mistake or pause, and only in a session already paid for.
 */
export const maxDuration = 60;

export const POST = handle(async (req) => {
  const body = await readJson<{ solveId?: unknown; ask?: unknown; nudge?: unknown }>(req, 8 * 1024);
  const { user, solveId, ref } = await liveContext(req, body.solveId, "study");
  const nudge = body.nudge === "mistake" || body.nudge === "stuck" ? body.nudge : undefined;
  const ask = typeof body.ask === "string" ? body.ask.trim().slice(0, 500) : "";
  if (!ask && !nudge) throw new HttpError(400, "Ask a question first.");
  const session = await getSession(user.userId, solveId);
  if (!session) throw new HttpError(409, "Start the live session first.");
  const about = nudge ? nudgeKey(session.state, nudge) : null;
  if (nudge && (about === null || !session.paid || isExhausted(session) || session.thread.some((t) => t.nudge === nudge && t.about === about))) {
    return json({ live: viewOf(session) });
  }

  const slot = begin("live", user.userId, user.email);
  const started = Date.now();
  try {
    const r = await runLiveHint({ ...ref, state: session.state, thread: session.thread, ask, nudge, wallet: walletFor(solveId) });
    // A student stuck on a blank page can ask too; that starts the session.
    const paid = await payOnce(user.userId, solveId);
    await addTurn(solveId, nudge && about !== null ? { ask: "", reply: r.reply, nudge, about } : { ask, reply: r.reply });
    await logLive(req, user.userId, solveId, started, { calls: [r.call], credits: paid.charged });
    return json({ live: viewOf((await getSession(user.userId, solveId)) ?? session), balance: paid.balance });
  } catch (err) {
    await logLive(req, user.userId, solveId, started, { error: err });
    throw liveError(err, "Couldn't get a hint just now. Try again.");
  } finally {
    slot.end();
  }
});
