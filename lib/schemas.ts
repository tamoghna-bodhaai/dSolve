import { z } from "zod";

/**
 * The contract between the models and the app.
 *
 * Two constraints shape every schema here, both driven by what provider-side
 * structured output actually accepts (OpenAI strict mode, Gemini responseSchema):
 *
 *  1. No validation keywords. `minimum`, `maximum`, `minLength`, `pattern` and
 *     friends are rejected or silently dropped by strict mode, so ranges live in
 *     `.describe()` text and are clamped in app code instead (see `normalize*`).
 *  2. `.nullable()`, never `.optional()`. Strict mode requires every property to
 *     appear in `required`, expressing "absent" as an explicit null.
 *  3. No unions for the visual payload. `z.discriminatedUnion` compiles to
 *     `oneOf`, which Azure rejects outright ("'oneOf' is not permitted"), and
 *     which Gemini accepts but then fails to satisfy — it returns complete,
 *     well-formed JSON that does not validate. The payload is a flat object
 *     keyed by `type` instead: verbose in the schema, but portable.
 *  4. No `z.tuple()`. It compiles to an array-of-schemas for `items`, which
 *     Alibaba's endpoint rejects outright ("[{'type':'number'},{'type':
 *     'number'}] is not of type 'object'") and which other providers handle
 *     inconsistently. Fixed-length pairs are named objects instead — portable,
 *     and far clearer for the model than positional arrays.
 *
 * Every `.describe()` is read by the model as instruction. Treat them as prompt.
 */

/* -------------------------------------------------------------------------- */
/* Visuals                                                                    */
/* -------------------------------------------------------------------------- */

const Vec2 = z.object({ x: z.number(), y: z.number() });
const Range = z.object({ min: z.number(), max: z.number() });

const plot2d = z.object({
  fns: z
    .array(
      z.object({
        expr: z
          .string()
          .describe(
            "Expression in x, in JavaScript/infix syntax NOT LaTeX: 'x^2 - 4', 'sin(x)/x', 'exp(-x)*cos(x)'.",
          ),
        label: z.string().describe("Legend label, e.g. 'y = x² - 4'."),
      }),
    )
    .describe("One to four curves to draw."),
  xDomain: Range.describe("Visible x range, e.g. min -5, max 5."),
  yDomain: Range.nullable().describe("Visible y range, or null to autoscale."),
  points: z
    .array(
      Vec2.extend({
        label: z.string().describe("e.g. 'root', 'max', '(2, 0)'."),
      }),
    )
    .describe("Marked points: roots, extrema, intersections. May be empty."),
  shade: z
    .array(
      z.object({
        fnIndex: z.number().describe("Index into `fns` of the curve to shade under."),
        from: z.number(),
        to: z.number(),
        label: z.string(),
      }),
    )
    .describe("Shaded regions for definite integrals / areas. May be empty."),
  xLabel: z.string(),
  yLabel: z.string(),
});

const geometry = z.object({
  bounds: z
    .object({
      xMin: z.number(),
      yMin: z.number(),
      xMax: z.number(),
      yMax: z.number(),
    })
    .describe("Viewport. Leave a margin around the figure so labels are not clipped."),
  showAxes: z.boolean(),
  elements: z
    .array(
      z.object({
        kind: z.enum([
          "point",
          "segment",
          "line",
          "ray",
          "circle",
          "polygon",
          "angle",
          "arc",
          "vector",
          "text",
        ]),
        label: z.string().describe("Visible label, e.g. 'A', 'r = 5'. Empty string for none."),
        coords: z
          .array(Vec2)
          .describe(
            "Defining points. point:1, segment/line/ray/vector:2, angle/arc:3 (vertex second), circle:2 (centre then rim point), polygon:3+, text:1.",
          ),
        radius: z
          .number()
          .nullable()
          .describe("Circle radius when given numerically instead of a rim point."),
        dashed: z.boolean().describe("True for construction lines."),
      }),
    )
    .describe("Drawn in order; later elements sit on top."),
});

const vectors = z.object({
  mode: z
    .enum(["freebody", "addition"])
    .describe("'freebody' anchors all vectors at the body; 'addition' chains them tip-to-tail."),
  shape: z
    .enum(["block", "incline", "pulley", "sphere", "rod", "point", "none"])
    .describe("Sketch of the body the forces act on."),
  inclineAngle: z
    .number()
    .nullable()
    .describe("Degrees from horizontal when shape is 'incline'; else null."),
  vectors: z
    .array(
      z.object({
        label: z.string().describe("e.g. 'mg', 'N', 'f = μN', 'T₁'."),
        angleDeg: z
          .number()
          .describe("Direction in degrees CCW from +x axis. 0 = right, 90 = up, 270 = down."),
        magnitude: z
          .number()
          .describe("Relative arrow length, 0-1. Use for visual proportion, not true scale."),
        kind: z
          .enum(["force", "velocity", "acceleration", "component", "resultant"])
          .describe("Drives colour and line style; 'component' renders dashed."),
      }),
    )
    .describe("Label every force. Include weight, normal, friction and tension where present."),
});

const circuit = z.object({
  grid: z
    .object({ cols: z.number(), rows: z.number() })
    .describe("Logical grid size; components snap to integer coordinates within it."),
  elements: z.array(
    z.object({
      kind: z.enum([
        "battery",
        "resistor",
        "capacitor",
        "inductor",
        "switch",
        "ammeter",
        "voltmeter",
        "bulb",
        "wire",
        "ground",
        "junction",
      ]),
      label: z.string().describe("e.g. 'R₁ = 4Ω', '12 V', 'C = 2μF'. Empty string for plain wire."),
      from: Vec2.describe("Grid coordinate of one terminal."),
      to: Vec2.describe("Grid coordinate of the other terminal. Same as `from` for junction/ground."),
    }),
  ),
  currents: z
    .array(
      z.object({
        label: z.string().describe("e.g. 'I₁'."),
        at: Vec2.describe("Grid coordinate to place the current-direction arrow."),
        angleDeg: z.number().describe("Arrow direction, degrees CCW from +x."),
      }),
    )
    .describe("Current-direction annotations. May be empty."),
});

const ray = z.object({
  axisLength: z.number().describe("Length of the principal axis in diagram units, e.g. 20."),
  elements: z.array(
    z.object({
      kind: z.enum(["convex-lens", "concave-lens", "convex-mirror", "concave-mirror", "plane-mirror", "surface"]),
      x: z.number().describe("Position along the principal axis."),
      focalLength: z.number().describe("Signed focal length in the same units."),
      label: z.string(),
    }),
  ),
  object: z
    .object({
      x: z.number().describe("Object distance, negative = left of the element."),
      height: z.number(),
      label: z.string(),
    })
    .nullable(),
  image: z
    .object({
      x: z.number(),
      height: z.number().describe("Negative for an inverted image."),
      virtual: z.boolean().describe("True renders the image and its rays dashed."),
      label: z.string(),
    })
    .nullable(),
});

const chemStructure = z.object({
  molecules: z.array(
    z.object({
      smiles: z.string().describe("Valid SMILES, e.g. 'CC(=O)Oc1ccccc1C(=O)O'."),
      label: z.string().describe("Name or role, e.g. 'aspirin', 'intermediate'."),
    }),
  ),
});

const flow = z.object({
  mermaid: z
    .string()
    .describe(
      "Complete Mermaid source, usually `flowchart LR`. Quote any label containing parentheses or math. No markdown fences.",
    ),
});

const table = z.object({
  headers: z.array(z.string()),
  rows: z
    .array(z.array(z.string()))
    .describe("Each row must have exactly as many cells as `headers`. Inline math may use $…$."),
});

const numberline = z.object({
  range: Range,
  ticks: z.array(z.object({ at: z.number(), label: z.string() })),
  intervals: z
    .array(
      z.object({
        from: z.number(),
        to: z.number(),
        closedLeft: z.boolean().describe("Filled dot when true, hollow when false."),
        closedRight: z.boolean(),
        label: z.string(),
      }),
    )
    .describe("Solution sets for inequalities and domains."),
});

const energyLevel = z.object({
  levels: z.array(
    z.object({
      energy: z.number().describe("Vertical position; the unit is whatever `unit` says."),
      label: z.string().describe("e.g. 'n = 2', '2p', 'σ*'."),
      occupancy: z.number().describe("Electrons in this level, 0-2 per orbital. 0 if not applicable."),
    }),
  ),
  unit: z.string().describe("e.g. 'eV'. Empty string if unitless."),
  transitions: z.array(
    z.object({
      fromIndex: z.number().describe("Index into `levels`."),
      toIndex: z.number(),
      label: z.string().describe("e.g. 'Hα, 656 nm'."),
    }),
  ),
});

export const VISUAL_TYPES = [
  "plot2d",
  "geometry",
  "vectors",
  "circuit",
  "ray",
  "chem_structure",
  "flow",
  "table",
  "numberline",
  "energy_level",
] as const;

/**
 * A diagram.
 *
 * Set `type`, then fill in ONLY the matching payload field and leave the other
 * nine null. The shape is flat rather than a union for provider portability —
 * see note 3 at the top of this file.
 */
export const VisualSchema = z
  .object({
    type: z.enum(VISUAL_TYPES).describe("Which payload below is filled in."),
    caption: z.string().describe("One line saying what the diagram shows."),
    plot2d: plot2d.nullable().describe("Function graphs. Null unless type is 'plot2d'."),
    geometry: geometry.nullable().describe("Coordinate geometry. Null unless type is 'geometry'."),
    vectors: vectors.nullable().describe("Free-body or vector addition. Null unless type is 'vectors'."),
    circuit: circuit.nullable().describe("DC circuits. Null unless type is 'circuit'."),
    ray: ray.nullable().describe("Lens and mirror optics. Null unless type is 'ray'."),
    chem_structure: chemStructure.nullable().describe("Organic structures. Null unless type is 'chem_structure'."),
    flow: flow.nullable().describe("Mechanisms and process chains. Null unless type is 'flow'."),
    table: table.nullable().describe("Tabular data. Null unless type is 'table'."),
    numberline: numberline.nullable().describe("Intervals and solution sets. Null unless type is 'numberline'."),
    energy_level: energyLevel.nullable().describe("Energy levels. Null unless type is 'energy_level'."),
  })
  .refine((v) => v[v.type] !== null && v[v.type] !== undefined, {
    message: "The payload field matching `type` must be filled in.",
  });

export type Visual = z.infer<typeof VisualSchema>;
export type VisualType = (typeof VISUAL_TYPES)[number];

/** A payload plus the shared caption — what each renderer receives. */
export type VisualPayload<K extends VisualType> = NonNullable<Visual[K]> & { caption: string };

export type Plot2DSpec = VisualPayload<"plot2d">;
export type GeometrySpec = VisualPayload<"geometry">;
export type VectorsSpec = VisualPayload<"vectors">;
export type CircuitSpec = VisualPayload<"circuit">;
export type RaySpec = VisualPayload<"ray">;
export type ChemStructureSpec = VisualPayload<"chem_structure">;
export type FlowSpec = VisualPayload<"flow">;
export type TableSpec = VisualPayload<"table">;
export type NumberLineSpec = VisualPayload<"numberline">;
export type EnergyLevelSpec = VisualPayload<"energy_level">;

/**
 * Each diagram type's payload schema on its own.
 *
 * The diagram agent is sent exactly one of these — a few hundred tokens —
 * instead of the full ten-slot `VisualSchema` (~3,250 tokens). A narrower
 * schema is also one the model fills in more reliably.
 */
export const VISUAL_PAYLOADS = {
  plot2d,
  geometry,
  vectors,
  circuit,
  ray,
  chem_structure: chemStructure,
  flow,
  table,
  numberline,
  energy_level: energyLevel,
} satisfies Record<VisualType, z.ZodType>;

/** What the diagram agent returns for one requested `type`. */
export function diagramSchema<K extends VisualType>(type: K) {
  return z.object({
    caption: z.string().describe("One line saying what the diagram shows."),
    [type]: VISUAL_PAYLOADS[type],
  } as { caption: z.ZodString } & Record<K, (typeof VISUAL_PAYLOADS)[K]>);
}

/* -------------------------------------------------------------------------- */
/* Pass 1 — classification                                                    */
/* -------------------------------------------------------------------------- */

export const SUBJECTS = ["mathematics", "physics", "chemistry", "other"] as const;
export const LEVELS = ["school", "board", "jee-main", "neet", "jee-advanced"] as const;
export const QUESTION_TYPES = ["mcq", "numerical", "proof", "derivation", "subjective"] as const;

export const ClassificationSchema = z.object({
  subject: z
    .enum(SUBJECTS)
    .describe("Use 'other' if the image contains no answerable academic question at all."),
  topic: z.string().describe("Specific chapter or topic, e.g. 'rotational mechanics', 'p-block elements'."),
  level: z
    .enum(LEVELS)
    .describe(
      "Hardest curriculum this question fits: 'school' (grade 6-10), 'board' (11-12 CBSE/ISC), 'jee-main', 'neet', 'jee-advanced'.",
    ),
  difficulty: z
    .number()
    .describe("Integer 1-5. 1 = one-step recall, 3 = multi-step standard, 5 = olympiad / JEE Advanced hardest."),
  questionType: z.enum(QUESTION_TYPES),
  questionText: z
    .string()
    .describe(
      "Faithful transcription of the question. Markdown, with all mathematics as LaTeX ($…$ inline, $$…$$ display). Transcribe exactly what is written — never correct, complete or solve it. Describe any figure in [square brackets].",
    ),
  options: z
    .array(z.string())
    .describe("MCQ options in order, LaTeX allowed, without the 'A)' prefix. Empty array if not an MCQ."),
  multipleQuestions: z.boolean().describe("True if the image holds more than one distinct question."),
  questionCount: z
    .number()
    .describe(
      "How many distinct questions the image holds, usually 1. Parts (a), (b), (c) of one numbered question count as ONE question; Q.9 and Q.10 count as two.",
    ),
  imageIssues: z
    .array(z.string())
    .describe(
      "Concrete problems that could cause misreading: 'lower third out of focus', 'figure cropped at right edge', 'glare over the exponent'. Empty array if the image is clean.",
    ),
  confidence: z.number().describe("0.0-1.0 confidence that the transcription is complete and correct."),
  needsVisual: z
    .boolean()
    .describe(
      "True only if a diagram would do work in the SOLUTION that prose cannot: a free-body diagram, a circuit, a ray diagram, a graph whose shape or intersection is the point, a geometric figure, a molecular structure. False for algebra, arithmetic, recall and most stoichiometry.",
    ),
  visualTypes: z
    .array(z.enum(VISUAL_TYPES))
    .describe("The diagram types the solution would most likely use, most useful first. Empty array if needsVisual is false."),
  selection: z
    .array(z.string())
    .describe(
      "Only when the student's instruction picked specific questions: their labels as printed, in order, e.g. ['Q3', 'Q5']. Empty array otherwise.",
    ),
});

export type Classification = z.infer<typeof ClassificationSchema>;

/* -------------------------------------------------------------------------- */
/* Pass 2 — solution                                                          */
/* -------------------------------------------------------------------------- */

export const StepSchema = z.object({
  title: z.string().describe("Short imperative heading, e.g. 'Resolve forces along the incline'."),
  body: z
    .string()
    .describe(
      "The working. Markdown with LaTeX ($…$ inline, $$…$$ display). Show intermediate algebra, carry units, and name the principle before applying it.",
    ),
  visual: VisualSchema.nullable().describe(
    "A diagram ONLY when it genuinely clarifies this step. Null otherwise — most steps need none.",
  ),
});

/** The fields every solution shape shares; only the step shape differs. */
const solutionFields = <S extends z.ZodType>(step: S) => ({
  restatement: z
    .string()
    .describe(
      "The question as the student was asked it, in one clear sentence and in its own terms. Never add a value, condition or simplification the question does not state. If solving needs an assumption, add it as a separate final sentence beginning 'Assuming'.",
    ),
  given: z.array(z.string()).describe("Known quantities with units, LaTeX allowed."),
  find: z.string().describe("What is being asked for."),
  approach: z
    .string()
    .describe("One to three sentences naming the strategy and why it works — before any algebra."),
  steps: z.array(step).describe("Ordered solution steps. Prefer several small steps over one dense one."),
  finalAnswer: z.string().describe("The answer alone, as LaTeX, with units."),
  answerChoice: z.string().nullable().describe("For an MCQ, the chosen option letter. Null otherwise."),
  checks: z
    .array(z.string())
    .describe("At least one real verification: dimensional analysis, a limiting case, or an order-of-magnitude check."),
  pitfalls: z.array(z.string()).describe("At least one mistake students actually make on this question."),
  concepts: z
    .array(
      z.object({
        name: z.string().describe("The principle, law or technique, e.g. 'Work–energy theorem', 'Integration by parts'."),
        statement: z
          .string()
          .describe("Its formula or one-line statement as used here, LaTeX allowed, e.g. '$W_{net} = \\Delta K$'."),
      }),
    )
    .describe("The one to four concepts and formulas this solution actually uses, most central first."),
});

/**
 * The finished solution as the app stores and renders it, diagrams included.
 *
 * No model is asked for this shape any more. The solver returns
 * `SolverOutputSchema`; diagram agents fill in each requested `visual`; the
 * pipeline assembles this. It stays a schema so saved records and the dev
 * gallery keep one validated type.
 */
export const SolutionSchema = z.object(solutionFields(StepSchema));

const stepFields = {
  title: StepSchema.shape.title,
  body: StepSchema.shape.body,
};

export const DiagramRequestSchema = z.object({
  type: z.enum(VISUAL_TYPES).describe("The narrowest diagram type that shows what this step needs."),
  brief: z
    .string()
    .describe(
      "Everything an illustrator needs to draw it without solving the problem: every object, label, value, angle, direction and axis range. They see the question and this step, nothing else.",
    ),
});

export type DiagramRequest = z.infer<typeof DiagramRequestSchema>;

/** Solver output when the intake said no diagram is needed: no diagram field at all. */
export const SolverOutputSchema = z.object(solutionFields(z.object(stepFields)));

/** Solver output when diagrams are allowed: a step may request one. */
export const SolverOutputWithDiagramsSchema = z.object(
  solutionFields(
    z.object({
      ...stepFields,
      diagram: DiagramRequestSchema.nullable().describe(
        "Request a diagram ONLY when it does work prose cannot for this step. Null otherwise — most steps need none.",
      ),
    }),
  ),
);

export type SolverOutput = z.infer<typeof SolverOutputWithDiagramsSchema>;

/* -------------------------------------------------------------------------- */
/* Cross-check                                                                */
/* -------------------------------------------------------------------------- */

export const CheckSchema = z.object({
  independentAnswer: z
    .string()
    .describe("Your own final answer, reached BEFORE reading the proposed one. LaTeX, with units."),
  independentChoice: z.string().nullable().describe("For an MCQ, your option letter. Null otherwise."),
  agrees: z
    .boolean()
    .describe(
      "True if the proposed answer matches yours: the same option, the same value within rounding, or an algebraically equivalent expression.",
    ),
  confidence: z.number().describe("0.0-1.0 confidence in your own answer."),
  discrepancy: z.string().describe("If you disagree, where the proposed answer goes wrong, in one sentence. Empty string if you agree."),
});

export type Check = z.infer<typeof CheckSchema>;

export type Solution = z.infer<typeof SolutionSchema>;
export type Step = z.infer<typeof StepSchema>;

/* -------------------------------------------------------------------------- */
/* Clamping — restores the invariants the JSON schema could not express        */
/* -------------------------------------------------------------------------- */

const clamp = (n: number, lo: number, hi: number) =>
  Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;

function questionCountFields(c: Classification) {
  // When the student picked questions, the picked labels ARE the count. Seen
  // live (gemini-3.1-flash-lite, 2026-11-24): asked for "only the second
  // question", it transcribed only Q.10 but still reported questionCount 2,
  // which would bill the student for a question nobody solved.
  const picked = (c.selection ?? []).filter((x) => String(x).trim()).length;
  if (picked > 0) {
    const questionCount = Math.min(picked, 20);
    return { questionCount, multipleQuestions: questionCount > 1 };
  }
  const raw = Number.isFinite(c.questionCount) ? Math.round(c.questionCount) : c.multipleQuestions ? 2 : 1;
  const questionCount = Math.min(Math.max(raw, c.multipleQuestions ? 2 : 1), 20);
  return { questionCount, multipleQuestions: questionCount > 1 };
}

export function normalizeClassification(c: Classification): Classification {
  return {
    ...c,
    difficulty: Math.round(clamp(c.difficulty, 1, 5)),
    confidence: clamp(c.confidence, 0, 1),
    // Records saved before questionCount existed have only the boolean.
    ...questionCountFields(c),
    options: c.subject === "other" ? [] : c.options,
    // Records saved before these fields existed lack them entirely.
    needsVisual: c.needsVisual === true && c.subject !== "other",
    visualTypes:
      c.needsVisual === true
        ? [...new Set((c.visualTypes ?? []).filter((t) => VISUAL_TYPES.includes(t)))]
        : [],
    // Records saved before guided intake lack it.
    selection: (c.selection ?? []).map((x) => String(x).trim()).filter(Boolean).slice(0, 20),
  };
}

/**
 * Repairs answer fields a model put in the wrong place.
 *
 * Seen live (glm-5.3-flash, 2026-11-24): a non-MCQ answer written into
 * `answerChoice` with `finalAnswer` left empty, which renders as a blank
 * answer box. An option letter only means something for an MCQ.
 */
export function normalizeAnswer<T extends { finalAnswer: string; answerChoice: string | null }>(
  out: T,
  questionType: Classification["questionType"],
): T {
  const choice = out.answerChoice?.trim() || null;
  if (questionType === "mcq") return { ...out, answerChoice: choice };
  return { ...out, finalAnswer: out.finalAnswer?.trim() ? out.finalAnswer : (choice ?? ""), answerChoice: null };
}

/**
 * Builds a `Visual` from one payload, filling the other nine slots with null.
 *
 * Only for hand-written specs (tests, the dev gallery). Model output arrives
 * with every field already present.
 */
export function makeVisual<K extends VisualType>(
  type: K,
  caption: string,
  payload: NonNullable<Visual[K]>,
): Visual {
  return {
    type,
    caption,
    plot2d: null,
    geometry: null,
    vectors: null,
    circuit: null,
    ray: null,
    chem_structure: null,
    flow: null,
    table: null,
    numberline: null,
    energy_level: null,
    [type]: payload,
  } as Visual;
}
