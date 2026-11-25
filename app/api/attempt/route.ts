import { REFUNDED, UNLOCKS, runAttemptReview, scrubAnswer } from "@/lib/attempt";
import { requireUser } from "@/lib/auth";
import { InsufficientCreditsError, charge, priceOf, refund } from "@/lib/credits";
import { db } from "@/lib/db";
import { HttpError, handle, ipOf, json, readJson } from "@/lib/http";
import { begin } from "@/lib/inflight";
import { MissingApiKeyError } from "@/lib/openrouter";
import { ImageTooLargeError, parseImageInput } from "@/lib/pipeline";
import { take } from "@/lib/ratelimit";
import { getSolve, getSolveRow, markSolve } from "@/lib/solves";
import { StudyBudgetError } from "@/lib/study";
import { logUsage } from "@/lib/usage";

/**
 * Try-first: mark a photo of the student's own working against the saved,
 * still-hidden solution.
 *
 * Correct or nearly-correct work unlocks the solution. Incorrect work gets
 * pointed feedback that does not give the answer away, and stays locked; the
 * student may try again (charged again) or give up. A photo that can't be
 * read, or isn't an attempt at this question, is refunded.
 */
export const maxDuration = 120;

const MAX_STORED_PHOTO = 1_500_000;

export const POST = handle(async (req) => {
  const user = await requireUser(req);
  const limit = take(`study:${user.userId}`);
  if (!limit.ok) throw new HttpError(429, `Too many requests. Try again in ${limit.retryAfter}s.`);

  const body = await readJson<{ solveId?: unknown; image?: unknown }>(req, 8 * 1024 * 1024);
  if (typeof body.solveId !== "string" || typeof body.image !== "string") throw new HttpError(400, "Attach a photo of your working.");

  const row = await getSolveRow(body.solveId);
  if (!row || row.user_id !== user.userId) throw new HttpError(404, "Not found.");
  if (!row.try_first || row.status !== "ok" || !row.solution || !row.classification) {
    throw new HttpError(400, "This solution isn't waiting for an attempt.");
  }

  let image;
  try {
    image = parseImageInput(body.image);
  } catch (err) {
    throw new HttpError(err instanceof ImageTooLargeError ? 413 : 400, err instanceof Error ? err.message : "That photo couldn't be read.");
  }

  const price = priceOf("attempt");
  const slot = begin("attempt", user.userId, user.email);
  const started = Date.now();
  let charged = 0;
  try {
    let balance = await charge(user.userId, price, "attempt", row.id);
    charged = price;

    const { review: raw, call } = await runAttemptReview({
      image,
      classification: row.classification,
      solution: row.solution,
      signal: req.signal,
    });
    const review = scrubAnswer(raw, row.solution.finalAnswer);

    if (REFUNDED.has(review.verdict)) {
      balance = await refund(user.userId, charged, "attempt", row.id);
      charged = 0;
    }
    const unlocked = UNLOCKS.has(review.verdict);
    await db()`
      INSERT INTO attempts (solve_id, user_id, photo, review, verdict, credits, cost_usd)
      VALUES (${row.id}, ${user.userId}, ${body.image.length <= MAX_STORED_PHOTO ? body.image : null},
              ${db().json(review as never)}, ${review.verdict}, ${charged}, ${call.cost})`;
    if (unlocked) await markSolve(user.userId, row.id, { unlock: true });
    await logUsage({
      userId: user.userId,
      kind: "attempt",
      solveId: row.id,
      credits: charged,
      costUsd: call.cost,
      calls: [call],
      ms: Date.now() - started,
      status: "ok",
      ip: ipOf(req),
    });
    console.info(
      `[attempt] ${user.email} · ${review.verdict} · ${call.model} · $${call.cost.toFixed(4)} · ${((Date.now() - started) / 1000).toFixed(1)}s`,
    );
    return json({ review, unlocked, balance, charged, solve: await getSolve(user.userId, row.id) });
  } catch (err) {
    if (charged > 0) await refund(user.userId, charged, "attempt", row.id).catch(() => {});
    const refused = err instanceof InsufficientCreditsError;
    await logUsage({
      userId: user.userId,
      kind: "attempt",
      solveId: row.id,
      ms: Date.now() - started,
      status: refused ? "refused" : "failed",
      error: err instanceof Error ? err.message : String(err),
      ip: ipOf(req),
    });
    if (refused) throw new HttpError(402, err.message);
    if (err instanceof StudyBudgetError) throw new HttpError(400, err.message);
    if (err instanceof MissingApiKeyError) {
      // A server misconfiguration: the operator needs the detail, the student does not.
      console.error("[attempt] OPENROUTER_API_KEY is not set");
      throw new HttpError(503, "dSolve is not set up to check working right now. Nothing was charged — please tell whoever runs your account.");
    }
    console.error("[attempt] failed", err);
    throw new HttpError(500, "Couldn't check your working just now. You haven't been charged — try again.");
  } finally {
    slot.end();
  }
});
