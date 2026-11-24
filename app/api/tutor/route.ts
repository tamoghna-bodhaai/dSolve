import { priceOf } from "@/lib/credits";
import { TutorRequestSchema, runTutor } from "@/lib/study";
import { parseStudyRequest, streamStudy } from "@/lib/study-route";

/**
 * The tutor: "explain this step" (simpler or deeper) and follow-up doubts on
 * a finished solution, streamed as text deltas over NDJSON.
 */
export const maxDuration = 120;

export async function POST(req: Request) {
  const parsed = await parseStudyRequest(req, TutorRequestSchema);
  if (!parsed.ok) return parsed.response;
  const { data: body, user } = parsed;

  return streamStudy({ req, user, kind: "tutor", credits: priceOf("tutor"), solveId: body.solveId }, async (send, signal) => {
    const gen = runTutor(body, signal);
    let next = await gen.next();
    while (!next.done) {
      send({ t: "delta", text: next.value });
      next = await gen.next();
    }
    const call = next.value;
    console.info(
      `[tutor] ${user.email} · ${body.mode} · ${call?.model ?? "-"} · $${(call?.cost ?? 0).toFixed(4)} · ${((call?.ms ?? 0) / 1000).toFixed(1)}s`,
    );
    send({ t: "done", costUsd: call?.cost ?? 0 });
    return call ? [call] : [];
  });
}
