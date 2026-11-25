"use client";

import { useEffect, useState } from "react";
import { SolutionView } from "@/components/SolutionView";
import { type Classification, type Solution, makeVisual } from "@/lib/schemas";

/**
 * A complete solution, rendered from a fixed object.
 *
 * Lets the whole output surface — spine, maths, diagram, answer box — be
 * checked without spending a model call, and makes the streaming path
 * inspectable: `?stream=1` reveals the solution field by field the way the
 * real partial object stream does.
 *
 * Visit /dev/solution.
 */

const CLASSIFICATION: Classification = {
  subject: "physics",
  topic: "friction on an inclined plane",
  level: "jee-main",
  difficulty: 3,
  questionType: "numerical",
  questionText: "A block of mass $m = 2.0$ kg rests on a rough incline…",
  options: [],
  multipleQuestions: false,
  questionCount: 1,
  imageIssues: [],
  confidence: 0.93,
  needsVisual: true,
  visualTypes: ["vectors"],
  selection: [],
};

const SOLUTION: Solution = {
  restatement:
    "A 2.0 kg block sits on a plane inclined at $30^\\circ$ with coefficient of static friction $\\mu_s = 0.40$. Decide whether it stays put, and find the friction force on it.",
  given: ["$m = 2.0\\ \\text{kg}$", "$\\theta = 30^\\circ$", "$\\mu_s = 0.40$", "$g = 9.8\\ \\text{m/s}^2$"],
  find: "Whether the block slides, and the magnitude of the friction force $f$",
  approach:
    "Resolve the weight along and perpendicular to the incline. The block stays at rest only if the component pulling it down the slope does not exceed the maximum static friction the surface can supply, $\\mu_s N$. Compare the two, then read off the actual friction force.",
  steps: [
    {
      title: "Resolve the weight along and perpendicular to the slope",
      body:
        "Choose axes along the incline ($x$) and normal to it ($y$). The weight $mg$ splits into\n\n$$mg\\sin\\theta \\quad \\text{(down the slope)}, \\qquad mg\\cos\\theta \\quad \\text{(into the surface)}$$\n\nThere is no acceleration perpendicular to the surface, so the normal force balances the perpendicular component:\n\n$$N = mg\\cos\\theta$$",
      visual: makeVisual(
        "vectors",
        "Forces on the block. The dashed arrow is the component of weight along the slope.",
        {
          mode: "freebody",
          shape: "incline",
          inclineAngle: 30,
          vectors: [
            { label: "mg", angleDeg: 270, magnitude: 1, kind: "force" },
            { label: "N", angleDeg: 120, magnitude: 0.87, kind: "force" },
            { label: "f", angleDeg: 30, magnitude: 0.5, kind: "force" },
            { label: "mg sin θ", angleDeg: 210, magnitude: 0.5, kind: "component" },
          ],
        },
      ),
    },
    {
      title: "Compute the driving force and the maximum available friction",
      body:
        "The component pulling the block down the slope is\n\n$$mg\\sin\\theta = 2.0 \\times 9.8 \\times \\sin 30^\\circ = 2.0 \\times 9.8 \\times 0.500 = 9.8\\ \\text{N}$$\n\nThe largest friction force the surface can supply is\n\n$$f_{\\max} = \\mu_s N = \\mu_s\\, mg\\cos\\theta = 0.40 \\times 2.0 \\times 9.8 \\times \\cos 30^\\circ$$\n$$f_{\\max} = 0.40 \\times 2.0 \\times 9.8 \\times 0.866 = 6.79\\ \\text{N}$$",
      visual: null,
    },
    {
      title: "Compare, and read off the friction that actually acts",
      body:
        "Since $mg\\sin\\theta = 9.8\\ \\text{N} > f_{\\max} = 6.79\\ \\text{N}$, the surface **cannot** hold the block: it slides.\n\nOnce it is sliding, static friction no longer applies — the friction acting is kinetic. With no separate $\\mu_k$ given, take $\\mu_k \\approx \\mu_s$, so the friction force acting is\n\n$$f = \\mu\\, mg\\cos\\theta = 6.79\\ \\text{N} \\approx 6.8\\ \\text{N}$$\n\nup the slope, opposing the motion.",
      visual: null,
    },
  ],
  finalAnswer: "\\text{The block slides; } f \\approx 6.8\\ \\text{N up the incline}",
  answerChoice: null,
  checks: [
    "Dimensions: $\\mu\\, mg\\cos\\theta$ is dimensionless × N = N. Correct.",
    "Limiting case: as $\\theta \\to 0$, $mg\\sin\\theta \\to 0$ while $f_{\\max} \\to \\mu mg$, so the block must stay — which it does.",
    "The critical angle is $\\theta_c = \\arctan\\mu_s = 21.8^\\circ$. Since $30^\\circ > 21.8^\\circ$, sliding is expected.",
  ],
  pitfalls: [
    "Writing $f = \\mu_s mg$ instead of $\\mu_s mg\\cos\\theta$ — friction scales with the normal force, not the full weight.",
    "Concluding $f = mg\\sin\\theta = 9.8$ N. That only holds while the block is static, and here it is not.",
    "Using $\\sin 30^\\circ$ where $\\cos 30^\\circ$ belongs when computing $N$.",
  ],
  concepts: [
    { name: "Limiting friction", statement: "$f_{\\max} = \\mu_s N$" },
    { name: "Resolving weight on an incline", statement: "$mg\\sin\\theta$ along, $mg\\cos\\theta$ normal" },
  ],
};

/** Field order roughly matches how the real stream fills the object in. */
const ORDER = [
  "restatement",
  "given",
  "find",
  "approach",
  "steps",
  "finalAnswer",
  "checks",
  "pitfalls",
  "concepts",
] as const;

export default function SolutionPreview() {
  const [streaming, setStreaming] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    // Read the flag after hydration — the server has no `location`, and
    // deciding during render would mismatch. Deferred so the state change does
    // not cascade out of the effect body.
    void Promise.resolve().then(() => setStreaming(location.search.includes("stream=1")));
  }, []);

  useEffect(() => {
    if (!streaming) return;
    const id = setInterval(() => setTick((t) => t + 1), 700);
    return () => clearInterval(id);
  }, [streaming]);

  // Derived, not stored: nothing has to reset it when the mode flips.
  const step = streaming ? Math.min(tick, ORDER.length) : ORDER.length;

  const draft = Object.fromEntries(
    ORDER.slice(0, step).map((k) => [
      k,
      // Reveal steps one at a time too, so the spine is seen growing.
      k === "steps" ? SOLUTION.steps.slice(0, streaming ? Math.max(1, step - 3) : undefined) : SOLUTION[k],
    ]),
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <SolutionView
        classification={CLASSIFICATION}
        tier="standard"
        draft={draft}
        streaming={streaming && step < ORDER.length}
        meta={
          step >= ORDER.length
            ? {
                tier: "standard",
                reason: "difficulty 3",
                classifierModel: "google/gemini-3.1-flash-lite",
                solverModel: "qwen/qwen3.8-flash",
                escalatedFrom: null,
                classifyMs: 1840,
                solveMs: 11200,
                totalMs: 13040,
                costUsd: 0.0046,
                budgetUsd: 0.05,
                check: { status: "agreed", note: "A second model reached the same answer independently." },
              }
            : null
        }
        showMeta
      />
    </main>
  );
}
