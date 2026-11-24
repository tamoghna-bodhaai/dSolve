import { priceOf } from "@/lib/credits";
import { PracticeRequestSchema, runPractice } from "@/lib/study";
import { parseStudyRequest, streamStudy } from "@/lib/study-route";

/**
 * "Practise similar": a fresh set of questions on the same concept, at the
 * difficulty and in the format the student chose, each with its own worked
 * solution and answer key. Questions stream in as they are written.
 *
 * Priced per set of up to five; a larger custom set costs one price per five.
 */
export const maxDuration = 300;

export async function POST(req: Request) {
  const parsed = await parseStudyRequest(req, PracticeRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { data, user } = parsed;
  const { context, solveId, ...request } = data;
  const credits = priceOf("practice") * Math.ceil(request.count / 5);

  return streamStudy({ req, user, kind: "practice", credits, solveId }, async (send, signal) => {
    const gen = runPractice(context, request, signal);
    let next = await gen.next();
    while (!next.done) {
      send({ t: "partial", questions: next.value });
      next = await gen.next();
    }
    const { questions, call } = next.value;
    console.info(
      `[practice] ${user.email} · ${request.count}× d${request.difficulty} ${request.format} · ${call.model} · $${call.cost.toFixed(4)} · ${(call.ms / 1000).toFixed(1)}s`,
    );
    send({ t: "set", questions });
    send({ t: "done", costUsd: call.cost });
    return [call];
  });
}
