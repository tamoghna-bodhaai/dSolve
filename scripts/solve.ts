/**
 * Runs the full multi-agent pipeline against a local image and prints the
 * result, with what every call cost.
 *
 * This is the primary correctness loop for the solver. It exercises exactly the
 * code path `app/api/solve/route.ts` uses, with no React, no streaming
 * transport and no browser in the way — so when a solution comes out wrong,
 * this tells you whether the fault is in the prompt, the schema or the UI.
 *
 *   npm run solve -- fixtures/question.jpg
 *   npm run solve -- fixtures/question.jpg --json
 *   npm run solve -- fixtures/question.jpg --tier hard   # try one tier on any image
 */
import { readFileSync } from "node:fs";
import { basename, extname, resolve } from "node:path";
import type { SolveEvent, SolveMeta } from "../lib/events";
import { parseImageInput, runSolve, selectRoute } from "../lib/pipeline";
import type { Tier } from "../lib/router";
import { SolutionSchema, VisualSchema } from "../lib/schemas";

try {
  process.loadEnvFile(resolve(process.cwd(), ".env.local"));
} catch {
  // Falls through to the ambient environment; openrouter() reports a missing key.
}

const MEDIA_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
};

const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;
const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const green = (s: string) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[0m`;

const rule = (label: string) => console.log(`\n${bold(label)} ${dim("─".repeat(Math.max(0, 66 - label.length)))}`);

async function main() {
  const args = process.argv.slice(2);
  const jsonOnly = args.includes("--json");
  const tierFlag = args.indexOf("--tier");
  const forceTier = tierFlag >= 0 ? args[tierFlag + 1] : undefined;
  if (forceTier && !["fast", "standard", "hard"].includes(forceTier)) {
    console.error(`--tier must be fast, standard or hard, not "${forceTier}"`);
    process.exit(2);
  }
  const path = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--tier");

  if (!path) {
    console.error("Usage: npm run solve -- <image path> [--json] [--tier fast|standard|hard]");
    process.exit(2);
  }

  const abs = resolve(path);
  const ext = extname(abs).toLowerCase();
  const mediaType = MEDIA_TYPES[ext];
  if (!mediaType) {
    console.error(`Unsupported image extension "${ext}". Supported: ${Object.keys(MEDIA_TYPES).join(", ")}`);
    process.exit(2);
  }

  const bytes = readFileSync(abs);
  const image = parseImageInput(bytes.toString("base64"), mediaType);

  if (!jsonOnly) {
    console.log(
      `\n${bold(basename(abs))} ${dim(`${(bytes.byteLength / 1024).toFixed(0)}KB ${mediaType}`)}`,
    );
  }

  const t0 = Date.now();
  let shown = 0;
  let attemptNo = 0;

  const emit = (e: SolveEvent) => {
    if (jsonOnly) return;
    switch (e.t) {
      case "classification": {
        const c = e.classification;
        rule("INTAKE");
        console.log(
          `  ${dim("detected")}    ${cyan(c.subject)} · ${c.topic} · ${c.level} · difficulty ${c.difficulty}/5 · ${c.questionType}`,
        );
        const conf = c.confidence >= 0.8 ? green : c.confidence >= 0.6 ? yellow : red;
        console.log(`  ${dim("confidence")}  ${conf(c.confidence.toFixed(2))}`);
        console.log(
          `  ${dim("diagrams")}    ${c.needsVisual ? cyan(`yes — ${c.visualTypes.join(", ") || "type unspecified"}`) : "no"}`,
        );
        if (c.questionCount > 1) {
          console.log(`  ${dim("questions")}   ${yellow(`${c.questionCount} in frame — budget scales per question`)}`);
        }
        if (c.imageIssues.length) console.log(`  ${dim("issues")}      ${yellow(c.imageIssues.join("; "))}`);
        console.log(`\n${dim("  transcription:")}`);
        for (const line of c.questionText.split("\n")) console.log(`    ${line}`);
        if (c.options.length) {
          console.log(dim("\n  options:"));
          c.options.forEach((o, i) => console.log(`    ${String.fromCharCode(65 + i)}) ${o}`));
        }

        const route = selectRoute(c, forceTier as Tier | undefined);
        rule("ROUTING");
        if (route.tier === null) {
          console.log(`  ${red("no solve")} — ${route.reason}`);
        } else {
          console.log(`  ${dim("tier")}     ${cyan(route.tier)}  ${dim(`cross-check: ${route.crossCheck ? "yes" : "no"}`)}`);
          console.log(`  ${dim("reason")}   ${route.reason}`);
          console.log(`  ${dim("model")}    ${route.models[0]}`);
          console.log(`  ${dim("backup")}   ${route.models.slice(1).join(", ") || "none"}`);
        }
        rule(`SOLVER ${dim(`(attempt ${++attemptNo})`)}`);
        break;
      }
      case "partial": {
        // Report step titles as they land, so a long solve is visibly alive.
        const steps = (e.solution.steps ?? []) as { title?: string; diagram?: { type?: string } | null }[];
        while (shown < steps.length - 1) {
          const s = steps[shown];
          if (!s?.title) break;
          console.log(`  ${dim(`${shown + 1}.`)} ${s.title}${s.diagram?.type ? dim(`  [diagram: ${s.diagram.type}]`) : ""}`);
          shown++;
        }
        break;
      }
      case "restart":
        console.log(`  ${yellow("↻")} ${e.reason}`);
        shown = 0;
        rule(`SOLVER ${dim(`(attempt ${++attemptNo})`)}`);
        break;
      case "visual":
        console.log(`  ${green("◆")} ${dim(`diagram for step ${e.step + 1}: ${e.visual.type} — ${e.visual.caption}`)}`);
        break;
      case "visual-failed":
        console.log(`  ${red("◇")} ${dim(`diagram for step ${e.step + 1} not drawn`)}`);
        break;
      case "check": {
        const col = e.check.status === "agreed" ? green : e.check.status === "skipped" ? dim : yellow;
        console.log(`  ${col(`cross-check: ${e.check.status}`)} ${dim(e.check.note)}`);
        break;
      }
      case "no-question":
      case "error":
        console.log(`  ${red("✗")} ${e.message}`);
        break;
    }
  };

  const result = await runSolve({ image, emit, forceTier: forceTier as Tier | undefined });
  const { classification: c, solution, meta } = result;

  if (jsonOnly) {
    console.log(JSON.stringify({ classification: c, route: result.route, solution, meta }, null, 2));
    return;
  }

  if (!solution) {
    printLedger(meta);
    if (result.route.tier !== null) process.exit(1);
    return;
  }

  const totalMs = Date.now() - t0;
  const usedModel = meta.solverModel;

  /* ---- render ---- */
  rule("SOLUTION");
  console.log(`  ${dim("restated")}  ${solution.restatement}`);
  if (solution.given.length) console.log(`  ${dim("given")}     ${solution.given.join(" · ")}`);
  console.log(`  ${dim("find")}      ${solution.find}`);
  console.log(`  ${dim("approach")}  ${solution.approach}`);

  solution.steps.forEach((s, i) => {
    console.log(`\n  ${bold(`${i + 1}. ${s.title}`)}`);
    for (const line of s.body.split("\n")) console.log(`     ${line}`);
    if (s.visual) {
      const parsed = VisualSchema.safeParse(s.visual);
      const tag = parsed.success ? green("valid") : red("INVALID");
      console.log(`     ${dim(`[visual: ${s.visual.type} — ${tag}]`)} ${dim(s.visual.caption)}`);
      if (!parsed.success) {
        for (const issue of parsed.error.issues.slice(0, 4)) {
          console.log(`       ${red("·")} ${issue.path.join(".")}: ${issue.message}`);
        }
      }
    }
  });

  console.log(`\n  ${bold("ANSWER")}  ${green(solution.finalAnswer)}`);
  if (solution.answerChoice) console.log(`  ${dim("option")}  ${green(solution.answerChoice)}`);
  if (solution.checks.length) {
    console.log(dim("\n  checks:"));
    for (const ch of solution.checks) console.log(`    · ${ch}`);
  }
  if (solution.pitfalls.length) {
    console.log(dim("\n  pitfalls:"));
    for (const p of solution.pitfalls) console.log(`    · ${p}`);
  }

  /* ---- quality gate: the things that silently degrade ---- */
  rule("CHECKS");
  const visuals = solution.steps.filter((s) => s.visual);
  const badVisuals = visuals.filter((s) => !VisualSchema.safeParse(s.visual).success);
  const schemaOk = SolutionSchema.safeParse(solution).success;

  const report = (ok: boolean, label: string) => console.log(`  ${ok ? green("✓") : red("✗")} ${label}`);
  report(schemaOk, "solution matches the schema");
  report(solution.steps.length >= 2, `${solution.steps.length} step(s)`);
  report(solution.checks.length > 0, `${solution.checks.length} verification check(s)`);
  report(solution.pitfalls.length > 0, `${solution.pitfalls.length} pitfall(s)`);
  report(badVisuals.length === 0, `${visuals.length} visual(s), ${badVisuals.length} invalid`);
  if (visuals.length) {
    console.log(`    ${dim(visuals.map((s) => s.visual!.type).join(", "))}`);
  }
  report(solution.finalAnswer.trim().length > 0, "non-empty final answer");
  if (c.questionType === "mcq") report(!!solution.answerChoice, "MCQ option selected");

  console.log(
    `\n  ${dim(`${usedModel} · ${meta.tier} tier · ${(totalMs / 1000).toFixed(1)}s total`)}`,
  );
  printLedger(meta);
  console.log();
}

/** Every model call made for the answer, and the total against the budget. */
function printLedger(meta: SolveMeta) {
  rule("COST");
  for (const call of meta.calls ?? []) {
    const tokens =
      call.inputTokens !== undefined ? `${call.inputTokens}→${call.outputTokens ?? "?"} tok` : "tokens unknown";
    const flag = call.failed ? red(` ✗ ${call.failed}`) : "";
    console.log(
      `  ${call.role.padEnd(8)} ${call.model.padEnd(30)} $${call.cost.toFixed(5)}${call.estimated ? dim(" est") : ""}  ${dim(`${tokens} · ${(call.ms / 1000).toFixed(1)}s`)}${flag}`,
    );
  }
  const total = meta.costUsd ?? 0;
  const cap = meta.budgetUsd ?? 0;
  const col = total <= cap ? green : red;
  console.log(`  ${bold("total")}    ${col(`$${total.toFixed(5)}`)} ${dim(`of $${cap} budget`)}`);
  if (meta.check) console.log(`  ${dim(`cross-check: ${meta.check.status}`)}`);
}

main().catch((err) => {
  console.error(red(`\n${err instanceof Error ? err.message : String(err)}`));
  if (process.env.DEBUG && err instanceof Error) console.error(dim(err.stack ?? ""));
  process.exit(1);
});
