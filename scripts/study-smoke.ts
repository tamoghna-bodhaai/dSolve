/**
 * Live smoke test for the tutor and practice agents, without the web server.
 *
 *   npx tsx --env-file=.env.local scripts/study-smoke.ts [format] [difficulty] [count]
 */
import { readFileSync } from "node:fs";
import { runPractice, runTutor, StudyContextSchema } from "../lib/study";

const ctx = StudyContextSchema.parse(JSON.parse(readFileSync(process.argv[5] ?? "fixtures/study-context.json", "utf8")));
const format = (process.argv[2] ?? "multi") as "multi";
const difficulty = Number(process.argv[3] ?? 4);
const count = Number(process.argv[4] ?? 3) as 3;

async function main() {
  console.log("── tutor: explain step 1, simpler");
  const t = runTutor({ context: ctx, mode: "step", stepIndex: 0, depth: "simpler", messages: [] });
  let r = await t.next();
  let text = "";
  while (!r.done) {
    text += r.value;
    r = await t.next();
  }
  console.log(text, `\n  [${r.value?.model} $${r.value?.cost.toFixed(4)} ${((r.value?.ms ?? 0) / 1000).toFixed(1)}s]`);

  console.log(`\n── practice: ${count} × ${format} at difficulty ${difficulty}`);
  const p = runPractice(ctx, { format, difficulty, count });
  let n = await p.next();
  let partials = 0;
  while (!n.done) {
    partials++;
    n = await p.next();
  }
  const { questions, call } = n.value;
  for (const [i, q] of questions.entries()) {
    console.log(`\nQ${i + 1} [${q.format}, d${q.difficulty}] ${q.question}`);
    q.options.forEach((o, j) => console.log(`   ${String.fromCharCode(65 + j)}) ${o}`));
    console.log(`   key: ${q.correctOptions.join(",") || q.numericAnswer} ${q.unit} | ${q.finalAnswer}`);
  }
  console.log(`\n  [${call.model} $${call.cost.toFixed(4)} ${(call.ms / 1000).toFixed(1)}s, ${partials} partials]`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
