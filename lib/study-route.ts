import type { z } from "zod";
import { AuthError, type StudentSession, requireUser } from "./auth";
import type { CallRecord } from "./budget";
import { InsufficientCreditsError, charge, refund } from "./credits";
import { ipOf } from "./http";
import { begin } from "./inflight";
import { MissingApiKeyError } from "./openrouter";
import { take } from "./ratelimit";
import { loadSettings } from "./settings";
import { StudyBudgetError } from "./study";
import { type StudyEvent, encodeStudyEvent } from "./study-events";
import { callsCost, logUsage } from "./usage";

/** Shared plumbing for the study routes: sign-in, limits, parsing, credits, streaming, usage. */

const MAX_BODY_BYTES = 256 * 1024;

const headers = {
  "content-type": "application/x-ndjson; charset=utf-8",
  "cache-control": "no-store, no-transform",
  // Stops nginx/proxy buffering from defeating the point of streaming.
  "x-accel-buffering": "no",
};

export function studyError(message: string, status: number, extra?: HeadersInit) {
  return new Response(encodeStudyEvent({ t: "error", message }), { status, headers: { ...headers, ...extra } });
}

export async function parseStudyRequest<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ ok: true; data: z.infer<S>; user: StudentSession } | { ok: false; response: Response }> {
  let user: StudentSession;
  try {
    await loadSettings();
    user = await requireUser(req);
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, response: studyError(err.message, err.status) };
    console.error("[study] auth", err);
    return { ok: false, response: studyError("The server couldn't check your sign-in. Try again.", 503) };
  }
  // A separate bucket from solving: reading a solution and asking about it
  // should not lock a student out of their next photo.
  const limit = take(`study:${user.userId}`);
  if (!limit.ok) {
    return {
      ok: false,
      response: studyError(`Too many requests. Try again in ${limit.retryAfter}s.`, 429, {
        "retry-after": String(limit.retryAfter),
      }),
    };
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return { ok: false, response: studyError("That request is too large.", 413) };
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: studyError("The request was malformed.", 400) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, response: studyError("The request was malformed.", 400) };
  return { ok: true, data: parsed.data, user };
}

export interface StudyJob {
  req: Request;
  user: StudentSession;
  kind: "tutor" | "practice";
  /** Credits to take before the work starts; refunded if it fails. */
  credits: number;
  solveId?: string | null;
}

/**
 * Charges, runs `work`, streams whatever it sends, and logs usage. A throw
 * becomes an `error` event and a refund. `work` returns its model calls.
 */
export function streamStudy(
  job: StudyJob,
  work: (send: (e: StudyEvent) => void, signal: AbortSignal) => Promise<CallRecord[]>,
) {
  const { req, user, kind } = job;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (e: StudyEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(encodeStudyEvent(e)));
        } catch {
          closed = true;
        }
      };
      // Stop paying for tokens nobody will read when the student navigates away.
      const abort = new AbortController();
      req.signal.addEventListener("abort", () => abort.abort());
      const slot = begin(kind, user.userId, user.email);
      const started = Date.now();
      let charged = 0;
      let calls: CallRecord[] = [];
      let failure = "";
      let refused = false;
      try {
        if (job.credits > 0) {
          const balance = await charge(user.userId, job.credits, kind, job.solveId ?? "");
          charged = job.credits;
          send({ t: "credits", balance, charged });
        }
        calls = await work(send, abort.signal);
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
        refused = err instanceof InsufficientCreditsError;
        if (charged > 0) {
          const balance = await refund(user.userId, charged, kind, job.solveId ?? "");
          charged = 0;
          send({ t: "credits", balance, charged: 0 });
        }
        if (!abort.signal.aborted) {
          if (!refused) console.error(`[${kind}] failed`, err);
          send({
            t: "error",
            message:
              err instanceof MissingApiKeyError
                ? "dSolve is not set up to answer right now. Nothing was charged — please tell whoever runs your account."
                : err instanceof StudyBudgetError || refused
                  ? failure
                  : `Something went wrong.${job.credits > 0 ? " Your credits were refunded." : ""} Please try again.`,
          });
        }
      } finally {
        slot.end();
      }
      await logUsage({
        userId: user.userId,
        kind,
        solveId: job.solveId ?? null,
        credits: charged,
        costUsd: callsCost(calls),
        calls,
        ms: Date.now() - started,
        status: refused ? "refused" : failure ? "failed" : "ok",
        error: failure,
        ip: ipOf(req),
      });
      if (!closed) {
        closed = true;
        controller.close();
      }
    },
  });
  return new Response(stream, { headers });
}
