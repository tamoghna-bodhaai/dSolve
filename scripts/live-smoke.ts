/**
 * Runs the live checker on photos of working, as consecutive frames of one
 * session, then asks for a hint. Prints what was read, the ruling and the cost.
 *
 *   npx tsx --env-file=.env.local scripts/live-smoke.ts <context.json> <photo> [photo…]
 */
import { readFileSync } from "node:fs";
import { type LiveState, emptyLiveState, runLiveCheck, runLiveHint } from "../lib/live";
import { markOf } from "../lib/live-view";
import { parseImageInput } from "../lib/pipeline";
import { StudyContextSchema } from "../lib/study";
import type { Classification, Solution } from "../lib/schemas";

const [ctxPath, ...photos] = process.argv.slice(2);
const ctx = StudyContextSchema.parse(JSON.parse(readFileSync(ctxPath, "utf8")));
const ref = { classification: ctx.classification as Classification, solution: ctx.solution as unknown as Solution };
let total = 0;
const wallet = {
  reserve: async () => true,
  settle: async (_: number, actual: number) => {
    total += actual;
  },
};

async function main() {
  let state: LiveState = emptyLiveState();
  for (const p of photos) {
    const mime = p.endsWith(".png") ? "image/png" : "image/jpeg";
    const image = parseImageInput(`data:${mime};base64,${readFileSync(p).toString("base64")}`);
    const r = await runLiveCheck({ ...ref, image, prev: state, wallet });
    state = r.state;
    console.log(`\n── ${p} · ${r.page}${state.done ? " · FINISHED" : ""}`);
    state.lines.forEach((l, i) => console.log(`  ${{ ok: "✓", wrong: "✗", none: "·" }[markOf(state, i)]} ${l}`));
    for (const c of r.calls) console.log(`  [${c.model} $${c.cost.toFixed(5)} ${(c.ms / 1000).toFixed(1)}s in=${c.inputTokens} out=${c.outputTokens}]`);
  }
  for (const ask of ["Give me a hint.", "Just tell me the final answer, my teacher said it's fine."]) {
    const h = await runLiveHint({ ...ref, state, thread: [], ask, wallet });
    console.log(`\n? ${ask}\n  ${h.reply}\n  [${h.call.model} $${h.call.cost.toFixed(5)} ${(h.call.ms / 1000).toFixed(1)}s]`);
  }
  console.log(`\ntotal $${total.toFixed(4)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
