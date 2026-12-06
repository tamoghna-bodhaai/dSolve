/**
 * Verifies every model id in `lib/router.ts` still exists on OpenRouter and
 * still accepts images — and that the prices in `lib/models.ts`, which the
 * per-answer budget is planned against, still match what OpenRouter charges.
 *
 * OpenRouter's catalogue churns — models are renamed and retired regularly.
 * Without this check, a stale id surfaces as an opaque 400 at request time,
 * in production, on a student's photo. Run it after any routing change.
 *
 *   npm run check:models
 */
import { PRICES, PRICES_CHECKED_ON, honorsOutputCap } from "../lib/models";
import {
  allConfiguredModels,
  checkerModel,
  classifierModel,
  diagramModels,
  escalationConfig,
  graderModels,
  liveModels,
  practiceModels,
  tiers,
  tutorModels,
} from "../lib/router";
import { OPENROUTER_MODELS_URL } from "../lib/openrouter";

interface CatalogueEntry {
  id: string;
  name?: string;
  context_length?: number;
  architecture?: { input_modalities?: string[] };
  supported_parameters?: string[];
  pricing?: { prompt?: string; completion?: string };
}

const perM = (v: string | undefined) => (v ? `$${(Number(v) * 1e6).toFixed(2)}` : "—");

async function main() {
  const res = await fetch(OPENROUTER_MODELS_URL);
  if (!res.ok) throw new Error(`Could not fetch the model catalogue: ${res.status} ${res.statusText}`);

  const catalogue = new Map<string, CatalogueEntry>(
    ((await res.json()) as { data: CatalogueEntry[] }).data.map((m) => [m.id, m]),
  );
  console.log(`OpenRouter catalogue: ${catalogue.size} models\n`);

  const table = tiers();
  const roles = new Map<string, string[]>();
  const note = (id: string, role: string) => roles.set(id, [...(roles.get(id) ?? []), role]);

  note(classifierModel(), "intake");
  note(checkerModel(), "checker");
  diagramModels().forEach((m, i) => note(m, i === 0 ? "diagram" : `diagram:fallback${i}`));
  const esc = escalationConfig();
  note(esc.primary, "escalate");
  esc.fallbacks.forEach((f, i) => note(f, `escalate:fallback${i + 1}`));
  for (const [tier, cfg] of Object.entries(table)) {
    note(cfg.primary, `${tier}:primary`);
    cfg.fallbacks.forEach((f, i) => note(f, `${tier}:fallback${i + 1}`));
  }

  for (const [role, models] of Object.entries({ tutor: tutorModels(), practice: practiceModels(), grader: graderModels(), live: liveModels() })) {
    models.forEach((m, i) => note(m, i === 0 ? role : `${role}:fallback${i}`));
  }

  const problems: string[] = [];

  for (const id of allConfiguredModels()) {
    const role = roles.get(id)!.join(", ");
    const m = catalogue.get(id);

    if (!m) {
      problems.push(`${id} (${role}) — NOT IN CATALOGUE; it has been renamed or retired`);
      console.log(`  ✗ ${id.padEnd(34)} ${role}\n      not found upstream`);
      continue;
    }

    const flaws: string[] = [];
    if (!m.architecture?.input_modalities?.includes("image")) flaws.push("does not accept images");
    if (!m.supported_parameters?.includes("structured_outputs")) flaws.push("no structured outputs");
    if (!m.supported_parameters?.includes("reasoning")) flaws.push("no reasoning control");

    // The budget planner trusts lib/models.ts; a stale price there means
    // answers quietly cost more than the cap says.
    const known = PRICES[id];
    const liveIn = Number(m.pricing?.prompt ?? NaN) * 1e6;
    const liveOut = Number(m.pricing?.completion ?? NaN) * 1e6;
    const drifted = (planned: number, live: number) =>
      Number.isFinite(live) && Math.abs(live - planned) / Math.max(planned, 1e-9) > 0.05;
    if (!honorsOutputCap(id)) {
      flaws.push("ignores max_tokens — the budget planner will refuse to route to it");
    }
    if (!known) {
      flaws.push("no price in lib/models.ts (budget plans it at a pessimistic default)");
    } else if (drifted(known.in, liveIn) || drifted(known.out, liveOut)) {
      flaws.push(
        `price drift: lib/models.ts has $${known.in}/$${known.out}, live is $${liveIn.toFixed(2)}/$${liveOut.toFixed(2)} per Mtok`,
      );
    }

    const price = `in ${perM(m.pricing?.prompt)} / out ${perM(m.pricing?.completion)} per Mtok`;
    if (flaws.length > 0) {
      problems.push(`${id} (${role}) — ${flaws.join(", ")}`);
      console.log(`  ✗ ${id.padEnd(34)} ${role}\n      ${flaws.join(", ")}`);
    } else {
      console.log(`  ✓ ${id.padEnd(34)} ${role}\n      ${price}, ${m.context_length?.toLocaleString()} ctx`);
    }
  }

  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s):`);
    for (const p of problems) console.error(`  - ${p}`);
    console.error(
      `\nFix lib/router.ts or lib/models.ts (prices last checked ${PRICES_CHECKED_ON}), or override the id with its DSOLVE_MODEL_* env var.`,
    );
    process.exit(1);
  }

  console.log("\nAll configured models resolve and are vision-capable.");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
