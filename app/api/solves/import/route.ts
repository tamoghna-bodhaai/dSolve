import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { HttpError, handle, json, readJson } from "@/lib/http";
import type { Classification, Solution } from "@/lib/schemas";
import type { SolveMeta } from "@/lib/events";
import { ImportRecordSchema, insertSolve } from "@/lib/solves";

/**
 * One-time import of what an older dSolve kept in this browser. Free: these
 * were solved before accounts existed. Ids are kept, so a repeated import is a
 * no-op rather than a duplicate.
 */
export const POST = handle(async (req) => {
  const s = await requireUser(req);
  const parsed = z.object({ records: z.array(ImportRecordSchema).max(50) }).safeParse(await readJson(req, 8 * 1024 * 1024));
  if (!parsed.success) throw new HttpError(400, "Those records couldn't be read.");
  let imported = 0;
  for (const r of parsed.data.records) {
    await insertSolve({
      id: `${r.id}-${s.userId.slice(0, 4)}`,
      userId: s.userId,
      at: r.at,
      source: "import",
      instruction: "",
      tryFirst: false,
      status: "ok",
      classification: r.classification as unknown as Classification,
      solution: r.solution as unknown as Solution,
      tier: r.tier,
      meta: r.meta as unknown as SolveMeta | null,
      thumb: r.thumb,
      costUsd: 0,
      credits: 0,
      thread: r.thread,
      explanations: r.explanations,
      practice: r.practice as never,
    });
    imported++;
  }
  return json({ imported });
});
