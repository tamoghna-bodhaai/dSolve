import { AuthError, requireUser } from "@/lib/auth";
import { Budget, maxBilledQuestions } from "@/lib/budget";
import { InsufficientCreditsError, balanceOf, charge, priceOf, refund } from "@/lib/credits";
import { type SolveEvent, type SolveMeta, encodeEvent } from "@/lib/events";
import { BusyError, begin } from "@/lib/inflight";
import { MissingApiKeyError } from "@/lib/openrouter";
import { ImageTooLargeError, parseImageInput, runSolve } from "@/lib/pipeline";
import { take } from "@/lib/ratelimit";
import { type Classification, ClassificationSchema } from "@/lib/schemas";
import { loadSettings } from "@/lib/settings";
import { insertSolve, newSolveId } from "@/lib/solves";
import { callsCost, logUsage } from "@/lib/usage";
import { ipOf } from "@/lib/http";

/**
 * The whole solve, streamed to the browser as NDJSON.
 *
 * The image is uploaded once and shared by every agent in `lib/pipeline.ts`.
 * Classification is emitted the moment it lands so the UI has something true
 * to show within a couple of seconds, while a hard question may take another
 * half-minute.
 *
 * Billing: intake runs first and counts the questions; only then are
 * `questions × price` credits charged. If the solve then fails for any reason
 * the charge is refunded, so a student pays only for answers they received.
 * The server saves the solve itself — the browser no longer writes history.
 *
 * Try-first: the solve runs exactly as normal, but nothing that reveals the
 * working or the answer is forwarded. The browser gets the question, coarse
 * progress and an id; the solution stays in Postgres until the student
 * attempts it or gives up (`/api/attempt`, `/api/solves/[id]/unlock`).
 */

// The Node runtime is the default and must not be declared explicitly here:
// a `runtime` segment config is rejected alongside Next 16's cacheComponents.
export const maxDuration = 300;

const MAX_BODY_BYTES = 8 * 1024 * 1024; // base64 inflates ~4/3; the 5MB image cap is enforced in parseImageInput
const MAX_THUMB_CHARS = 200_000;
const MAX_TEXT_CHARS = 6_000;
const MAX_INSTRUCTION_CHARS = 300;

function errorResponse(message: string, status: number, extraHeaders?: HeadersInit) {
  return new Response(encodeEvent({ t: "error", message, retryable: status >= 500 }), {
    status,
    headers: { "content-type": "application/x-ndjson", ...extraHeaders },
  });
}

/** Events a try-first student may see before attempting. */
const TRY_FIRST_VISIBLE = new Set<SolveEvent["t"]>(["classification", "no-question", "error", "credits"]);

export async function POST(req: Request) {
  let user;
  try {
    await loadSettings();
    user = await requireUser(req);
  } catch (err) {
    if (err instanceof AuthError) return errorResponse(err.message, err.status);
    console.error("[solve] auth", err);
    return errorResponse("The server couldn't check your sign-in. Try again.", 503);
  }

  const limit = take(`solve:${user.userId}`);
  if (!limit.ok) {
    return errorResponse(`Too many requests. Try again in ${limit.retryAfter}s.`, 429, {
      "retry-after": String(limit.retryAfter),
    });
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return errorResponse("That image is too large. Retake the photo and try again.", 413);
  }

  let body: { image?: unknown; text?: unknown; edit?: unknown; instruction?: unknown; thumb?: unknown; tryFirst?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    // Don't surface the JSON parser's own wording; it is developer-speak and
    // reaches the student verbatim.
    return errorResponse("The upload was malformed. Try taking the photo again.", 400);
  }

  // Three ways in: a photo, a typed question, or a transcript the student
  // corrected (which may carry the original photo for figure layout).
  const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_TEXT_CHARS) : "";
  const instruction = typeof body.instruction === "string" ? body.instruction.trim().slice(0, MAX_INSTRUCTION_CHARS) : "";
  let edit: Classification | undefined;
  if (body.edit !== undefined) {
    const parsed = ClassificationSchema.safeParse(body.edit);
    if (!parsed.success || !parsed.data.questionText.trim()) {
      return errorResponse("The corrected question couldn't be read. Try editing it again.", 400);
    }
    edit = parsed.data;
  }
  const hasImage = typeof body.image === "string" && body.image.length > 0;
  if (!hasImage && !text && !edit) {
    return errorResponse("Nothing to solve. Take a photo or type the question.", 400);
  }
  const source: "photo" | "text" | "edit" = edit ? "edit" : hasImage ? "photo" : "text";
  const thumb = typeof body.thumb === "string" && body.thumb.length <= MAX_THUMB_CHARS ? body.thumb : null;
  const tryFirst = body.tryFirst === true;

  let image = null;
  if (hasImage) {
    try {
      image = parseImageInput(body.image as string);
    } catch (err) {
      if (err instanceof ImageTooLargeError) return errorResponse(err.message, 413);
      return errorResponse(
        err instanceof Error ? err.message : "That image couldn't be read. Try taking it again.",
        400,
      );
    }
  }

  const price = priceOf("solve");
  const balance = await balanceOf(user.userId);
  if (price > 0 && balance < price) {
    return errorResponse(new InsufficientCreditsError(price, balance).message, 402);
  }

  let slot: ReturnType<typeof begin>;
  try {
    slot = begin("solve", user.userId, user.email);
  } catch (err) {
    if (err instanceof BusyError) {
      return errorResponse(err.message, 503, { "retry-after": String(err.retryAfter) });
    }
    throw err;
  }

  const ip = ipOf(req);
  const userId = user.userId;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (e: SolveEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeEvent(e)));
        } catch {
          closed = true; // client gone; keep working so the solve still saves
        }
      };
      const close = () => {
        if (!closed) {
          closed = true;
          controller.close();
        }
      };

      let progressSent: string | null = null;
      const send = (e: SolveEvent) => {
        if (e.t === "classification") slot.stage("solving");
        if (e.t === "check") slot.stage("checking");
        if (!tryFirst || TRY_FIRST_VISIBLE.has(e.t)) return write(e);
        // Try-first: translate solver activity into coarse progress only.
        const stage = e.t === "check" ? "checking" : e.t === "partial" || e.t === "restart" ? "solving" : null;
        if (stage && stage !== progressSent) {
          progressSent = stage;
          write({ t: "progress", stage });
        }
      };

      // The client going away mid-solve is routine (navigation, app switch on
      // mobile). Abort the upstream call so we stop paying for tokens nobody
      // will read — except in try-first, where the student is expected to put
      // the phone down and work, and the solution must still be saved.
      const abort = new AbortController();
      if (!tryFirst) req.signal.addEventListener("abort", () => abort.abort());

      const budget = new Budget();
      const started = Date.now();
      const solveId = newSolveId();
      let charged = 0;
      let classification: Classification | null = null;

      const finish = async (status: "ok" | "failed" | "no-question", result: {
        solution?: Parameters<typeof insertSolve>[0]["solution"];
        tier?: Parameters<typeof insertSolve>[0]["tier"];
        meta?: SolveMeta | null;
        error?: string;
      }) => {
        if (status !== "ok" && charged > 0) {
          const left = await refund(userId, charged, "solve", solveId);
          write({ t: "credits", balance: left, charged: 0 });
          charged = 0;
        }
        const cost = callsCost(budget.calls);
        await insertSolve({
          id: solveId,
          userId,
          source,
          instruction,
          tryFirst,
          status,
          classification,
          solution: result.solution ?? null,
          tier: result.tier ?? null,
          meta: result.meta ?? null,
          thumb,
          costUsd: cost,
          credits: charged,
        }).catch((err) => console.error("[solve] save failed", err));
        await logUsage({
          userId,
          kind: "solve",
          solveId,
          credits: charged,
          costUsd: cost,
          calls: budget.calls,
          ms: Date.now() - started,
          status: status === "failed" ? "failed" : "ok",
          error: result.error,
          ip,
        });
      };

      try {
        const result = await runSolve({
          image,
          text: text || undefined,
          instruction,
          classificationOverride: edit,
          emit: (e) => {
            if (e.t === "classification") classification = e.classification;
            // The final `done` is sent below, after the save, so the browser
            // never sees `done` for a solve it cannot reopen yet.
            if (e.t !== "done") send(e);
          },
          signal: abort.signal,
          budget,
          onClassified: async (c) => {
            const n = Math.min(Math.max(1, Math.round(c.questionCount)), maxBilledQuestions());
            const left = await charge(userId, n * price, "solve", solveId);
            charged = n * price;
            write({ t: "credits", balance: left, charged });
          },
        });

        const m = result.meta;
        if (result.solution) {
          await finish("ok", { solution: result.solution, tier: result.route.tier, meta: m });
          if (tryFirst) {
            write({ t: "progress", stage: "ready" });
            write({ t: "locked", id: solveId });
            // The meta carries the checker's note, which can state the answer.
            write({ t: "done", meta: { ...m, check: null } });
          } else {
            write({ t: "saved", id: solveId });
            write({ t: "done", meta: m });
          }
        } else {
          await finish(result.route.tier === null ? "no-question" : "failed", { meta: m, error: "no solution" });
          write({ t: "done", meta: m });
        }
        console.info(
          `[solve] ${user.email} · ${m.tier ?? "none"} · ${m.solverModel ?? "-"} · $${(m.costUsd ?? 0).toFixed(4)} of $${m.budgetUsd} · ${charged} cr · ${m.calls?.length ?? 0} calls · check ${m.check?.status ?? "n/a"} · ${(m.totalMs / 1000).toFixed(1)}s${tryFirst ? " · try-first" : ""}${source !== "photo" ? ` · ${source}` : ""}${instruction ? " · instr" : ""}`,
        );
      } catch (err) {
        if (err instanceof InsufficientCreditsError) {
          await finish("failed", { error: "insufficient credits" });
          write({ t: "error", message: err.message, retryable: false });
        } else if (abort.signal.aborted) {
          await finish("failed", { error: "cancelled" });
        } else {
          console.error("[solve] failed", err);
          await finish("failed", { error: err instanceof Error ? err.message : String(err) });
          const message =
            err instanceof MissingApiKeyError
              ? "dSolve is not set up to solve right now. Nothing was charged — please tell whoever runs your account."
              : err instanceof Error && /abort/i.test(err.name)
                ? "The request was cancelled."
                : "Something went wrong while solving. Your credits were refunded. Please try again.";
          // Retrying cannot fix a missing key; it can fix a provider hiccup.
          write({ t: "error", message, retryable: !(err instanceof MissingApiKeyError) });
        }
      } finally {
        slot.end();
        close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store, no-transform",
      // Stops nginx/proxy buffering from defeating the point of streaming.
      "x-accel-buffering": "no",
    },
  });
}
