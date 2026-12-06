import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  CheckSchema,
  ClassificationSchema,
  SolutionSchema,
  SolverOutputSchema,
  SolverOutputWithDiagramsSchema,
  VISUAL_TYPES,
  VisualSchema,
  diagramSchema,
} from "../schemas";
import { AttemptReviewSchema } from "../attempt";
import { LivePageSchema, LiveVerdictSchema } from "../live";
import { PracticeSetSchema } from "../practice";

/**
 * Guards the JSON Schema we send to providers.
 *
 * Every constraint here was learned from a live 400, not from the docs — the
 * build is perfectly happy with all of them, and they fail only at the
 * provider, mid-solve, for whichever model happens to be routed to.
 */

const asJson = (s: z.ZodType) => z.toJSONSchema(s, { io: "input", unrepresentable: "any" });

/** Every nested schema node, depth-first. */
function* nodes(value: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(value)) {
    for (const v of value) yield* nodes(v);
    return;
  }
  if (value && typeof value === "object") {
    yield value as Record<string, unknown>;
    for (const v of Object.values(value)) yield* nodes(v);
  }
}

const paths = (schema: z.ZodType, predicate: (n: Record<string, unknown>) => boolean) =>
  [...nodes(asJson(schema))].filter(predicate).length;

const SENT_TO_MODELS: [string, z.ZodType][] = [
  ["Classification", ClassificationSchema as z.ZodType],
  ["Solution", SolutionSchema as z.ZodType],
  ["Visual", VisualSchema as z.ZodType],
  ["SolverOutput", SolverOutputSchema as z.ZodType],
  ["SolverOutputWithDiagrams", SolverOutputWithDiagramsSchema as z.ZodType],
  ["Check", CheckSchema as z.ZodType],
  ["AttemptReview", AttemptReviewSchema as z.ZodType],
  ["LivePage", LivePageSchema as z.ZodType],
  ["LiveVerdict", LiveVerdictSchema as z.ZodType],
  ["PracticeSet", PracticeSetSchema as z.ZodType],
  ...VISUAL_TYPES.map((t): [string, z.ZodType] => [`Diagram(${t})`, diagramSchema(t) as z.ZodType]),
];

describe.each(SENT_TO_MODELS)("%s JSON Schema", (_name, schema) => {
  it("uses no `oneOf` — Azure rejects it outright", () => {
    // "Invalid schema for response_format: 'oneOf' is not permitted."
    // z.discriminatedUnion emits oneOf, which is why the visual payload is a
    // flat type-keyed object rather than a union.
    expect(paths(schema, (n) => "oneOf" in n)).toBe(0);
  });

  it("uses no array-valued `items` — Alibaba rejects it", () => {
    // "[{'type':'number'},{'type':'number'}] is not of type 'object'".
    // z.tuple() emits this; fixed-length pairs are named objects instead.
    expect(paths(schema, (n) => Array.isArray(n.items))).toBe(0);
  });

  it("uses no `prefixItems` — the other tuple encoding", () => {
    expect(paths(schema, (n) => "prefixItems" in n)).toBe(0);
  });

  it("declares no numeric or length constraints, which strict mode drops", () => {
    const banned = ["minimum", "maximum", "minLength", "maxLength", "minItems", "maxItems", "pattern"];
    expect(paths(schema, (n) => banned.some((k) => k in n))).toBe(0);
  });

  it("is serialisable", () => {
    expect(() => JSON.stringify(asJson(schema))).not.toThrow();
  });
});

describe("Visual payload shape", () => {
  it("carries one nullable payload field per declared type", () => {
    const json = asJson(VisualSchema as z.ZodType) as {
      properties?: Record<string, unknown>;
    };
    const props = Object.keys(json.properties ?? {});
    // type + caption + one slot per visual kind.
    expect(props).toContain("type");
    expect(props).toContain("caption");
    for (const t of ["plot2d", "geometry", "vectors", "circuit", "ray", "chem_structure", "flow", "table", "numberline", "energy_level"]) {
      expect(props).toContain(t);
    }
  });
});

describe("schemas sent to models stay small", () => {
  const tokens = (s: z.ZodType) => JSON.stringify(asJson(s)).length / 3.5;

  it("keeps diagram payloads out of the solver's schema", () => {
    // The full visual schema is ~3,700 tokens; it must never ride along on
    // every solve again.
    expect(tokens(SolverOutputWithDiagramsSchema as z.ZodType)).toBeLessThan(1_000);
    expect(tokens(SolverOutputSchema as z.ZodType)).toBeLessThan(tokens(SolverOutputWithDiagramsSchema as z.ZodType));
  });

  it("sends each diagram agent only its own type", () => {
    for (const t of VISUAL_TYPES) {
      const json = asJson(diagramSchema(t) as z.ZodType) as { properties?: Record<string, unknown> };
      expect(Object.keys(json.properties ?? {}).sort()).toEqual(["caption", t].sort());
    }
  });
});
