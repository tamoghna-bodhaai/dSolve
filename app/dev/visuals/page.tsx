import type { Metadata } from "next";
import { Visual } from "@/components/visuals/Visual";
import { type Visual as VisualSpec, makeVisual } from "@/lib/schemas";

/**
 * Every visual renderer, with a representative spec.
 *
 * Diagrams are the most failure-prone part of the output and the hardest to
 * verify through the real pipeline — you would need to find a question that
 * happens to produce each type. This page renders all ten deterministically,
 * so a regression in a renderer shows up immediately and for free.
 *
 * Visit /dev/visuals.
 */

export const metadata: Metadata = { title: "dSolve — visual renderers", robots: "noindex" };

const SPECS: VisualSpec[] = [
  makeVisual("plot2d", "The parabola y = x² − 4, with its roots marked and the area to the x-axis shaded.", {
    fns: [{ expr: "x^2 - 4", label: "y = x² − 4" }],
    xDomain: { min: -5, max: 5 },
    yDomain: { min: -6, max: 12 },
    points: [
      { x: -2, y: 0, label: "x = −2" },
      { x: 2, y: 0, label: "x = 2" },
    ],
    shade: [{ fnIndex: 0, from: -2, to: 2, label: "area" }],
    xLabel: "x",
    yLabel: "y",
  }),

  makeVisual("vectors", "Free-body diagram for a block at rest on a 30° rough incline.", {
    mode: "freebody",
    shape: "incline",
    inclineAngle: 30,
    vectors: [
      // Angles for a slope rising to the right at θ = 30°:
      // weight 270, outward normal 90 + θ, up-slope θ, down-slope 180 + θ.
      { label: "mg", angleDeg: 270, magnitude: 1, kind: "force" },
      { label: "N", angleDeg: 120, magnitude: 0.86, kind: "force" },
      { label: "f", angleDeg: 30, magnitude: 0.5, kind: "force" },
      { label: "mg sin θ", angleDeg: 210, magnitude: 0.5, kind: "component" },
    ],
  }),

  makeVisual("vectors", "Adding two velocity vectors tip-to-tail; the dashed arrow is the resultant.", {
    mode: "addition",
    shape: "none",
    inclineAngle: null,
    vectors: [
      { label: "u = 6 m/s", angleDeg: 0, magnitude: 1, kind: "velocity" },
      { label: "v = 4 m/s", angleDeg: 75, magnitude: 0.7, kind: "velocity" },
    ],
  }),

  makeVisual("geometry", "Triangle ABC with the circumcircle through all three vertices.", {
    bounds: { xMin: -1, yMin: -1, xMax: 9, yMax: 7 },
    showAxes: true,
    elements: [
      { kind: "polygon", label: "", coords: [{ x: 1, y: 1 }, { x: 7, y: 1 }, { x: 4, y: 5.5 }], radius: null, dashed: false },
      { kind: "point", label: "A", coords: [{ x: 1, y: 1 }], radius: null, dashed: false },
      { kind: "point", label: "B", coords: [{ x: 7, y: 1 }], radius: null, dashed: false },
      { kind: "point", label: "C", coords: [{ x: 4, y: 5.5 }], radius: null, dashed: false },
      { kind: "circle", label: "", coords: [{ x: 4, y: 2.19 }], radius: 3.4, dashed: true },
      { kind: "angle", label: "θ", coords: [{ x: 7, y: 1 }, { x: 1, y: 1 }, { x: 4, y: 5.5 }], radius: null, dashed: false },
    ],
  }),

  makeVisual("circuit", "A 12 V cell driving 4 Ω and 6 Ω in series, with an ammeter in the loop.", {
    grid: { cols: 6, rows: 3 },
    elements: [
      { kind: "battery", label: "12 V", from: { x: 0, y: 2 }, to: { x: 0, y: 0 } },
      { kind: "resistor", label: "R₁ = 4Ω", from: { x: 0, y: 0 }, to: { x: 3, y: 0 } },
      { kind: "resistor", label: "R₂ = 6Ω", from: { x: 3, y: 0 }, to: { x: 6, y: 0 } },
      { kind: "wire", label: "", from: { x: 6, y: 0 }, to: { x: 6, y: 2 } },
      { kind: "ammeter", label: "A", from: { x: 6, y: 2 }, to: { x: 3, y: 2 } },
      { kind: "wire", label: "", from: { x: 3, y: 2 }, to: { x: 0, y: 2 } },
    ],
    currents: [{ label: "I", at: { x: 1.4, y: 0 }, angleDeg: 0 }],
  }),

  makeVisual("ray", "A 3 cm object 20 cm from a converging lens of focal length 15 cm.", {
    axisLength: 160,
    elements: [{ kind: "convex-lens", x: 0, focalLength: 15, label: "f = 15 cm" }],
    object: { x: -20, height: 9, label: "O" },
    image: { x: 60, height: -9, virtual: false, label: "I" },
  }),

  makeVisual("chem_structure", "Aspirin, and the salicylic acid it hydrolyses to.", {
    molecules: [
      { smiles: "CC(=O)Oc1ccccc1C(=O)O", label: "aspirin" },
      { smiles: "OC(=O)c1ccccc1O", label: "salicylic acid" },
    ],
  }),

  makeVisual("flow", "SN1 substitution, by stage.", {
    mermaid:
      'flowchart LR\n  A["R-Br"] -->|slow| B["carbocation R+"]\n  B -->|fast| C["R-OH"]\n  B -->|fast| D["rearranged product"]',
  }),

  makeVisual("table", "ICE table for the ammonia equilibrium in a 2.0 L vessel.", {
    headers: ["", "$N_2$", "$H_2$", "$NH_3$"],
    rows: [
      ["Initial (mol)", "1.00", "3.00", "0"],
      ["Change (mol)", "$-0.30$", "$-0.90$", "$+0.60$"],
      ["Equilibrium (mol)", "0.70", "2.10", "0.60"],
      ["Equilibrium (M)", "0.35", "1.05", "0.30"],
    ],
  }),

  makeVisual("numberline", "Solution set of x² − x − 6 < 0.", {
    range: { min: -5, max: 5 },
    ticks: [
      { at: -4, label: "−4" },
      { at: -2, label: "−2" },
      { at: 0, label: "0" },
      { at: 3, label: "3" },
      { at: 5, label: "5" },
    ],
    intervals: [{ from: -2, to: 3, closedLeft: false, closedRight: false, label: "(−2, 3)" }],
  }),

  makeVisual("energy_level", "Hydrogen energy levels with the first two Balmer transitions.", {
    levels: [
      { energy: -13.6, label: "n = 1", occupancy: 1 },
      { energy: -3.4, label: "n = 2", occupancy: 0 },
      { energy: -1.51, label: "n = 3", occupancy: 0 },
      { energy: -0.85, label: "n = 4", occupancy: 0 },
    ],
    unit: "eV",
    transitions: [
      { fromIndex: 2, toIndex: 1, label: "Hα 656 nm" },
      { fromIndex: 3, toIndex: 1, label: "Hβ 486 nm" },
    ],
  }),
];

export default async function VisualGallery({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  // ?from=&to= slices the list, so a screenshot can reach renderers that sit
  // below the fold without scrolling.
  const { from, to } = await searchParams;
  const specs = SPECS.slice(Number(from ?? 0) || 0, Number(to ?? SPECS.length) || SPECS.length);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-sans text-xl font-semibold text-ink">Visual renderers</h1>
      <p className="mt-1 font-sans text-sm text-ink-2">
        Every diagram type with a representative spec. Not linked from the app.
      </p>

      <div className="mt-8 flex flex-col gap-8">
        {specs.map((spec, i) => (
          <section key={i}>
            <h2 className="eyebrow">{spec.type}</h2>
            <Visual spec={spec} />
          </section>
        ))}

        <section>
          <h2 className="eyebrow">malformed spec (must degrade, not crash)</h2>
          <Visual spec={{ type: "plot2d", caption: "broken", fns: "not an array" }} />
          <p className="font-sans text-sm text-ink-2">
            Nothing rendered above this line, and the page still works.
          </p>
        </section>
      </div>
    </main>
  );
}
