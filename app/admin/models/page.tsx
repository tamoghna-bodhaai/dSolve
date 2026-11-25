"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Badge, ErrorNote, PageTitle, btnDangerCls, btnGhostCls, inputCls, useAdmin } from "@/components/admin/kit";
import {
  CATALOG_KEY,
  Field,
  SaveBar,
  SourceBadge,
  money,
  parseList,
  useSettingsForm,
  type CatalogRow,
  type LiveModel,
  type ModelEntry,
  type SettingView,
  type SettingsForm,
  type Source,
} from "@/components/admin/settings-form";

/* ------------------------------------------------------------ role facts */

type Need = "vision" | "structured" | "reasoning";

interface Role {
  group: string;
  id: string;
  name: string;
  /** One line under the title. */
  summary: string;
  /** What the student sees this as. */
  feature: string;
  when: string;
  input: string;
  output: string;
  needs: Need[];
  budget: string;
  /** How its result feeds the rest of the pipeline. */
  effect?: string;
}

const NEED_LABEL: Record<Need, string> = {
  vision: "Accepts images",
  structured: "Structured output",
  reasoning: "Reasoning control",
};

const SOLVE_ROLES: Role[] = [
  {
    group: "LLM · Intake",
    id: "intake",
    name: "Intake",
    summary: "Reads the student's photo or typed question, transcribes it, counts the questions and tags each one.",
    feature: "The transcript the student can correct before solving",
    when: "First, on every solve. Skipped when the student submits a corrected transcript.",
    input: "Photo (or typed text) plus the student's instruction, e.g. “only Q2” or “explain in Hinglish”.",
    output: "Transcript, subject, topic, level, question type, difficulty 1–5, confidence, whether a diagram would help.",
    needs: ["vision", "structured"],
    budget: "Comes out of the per-question cap (Settings → Limits). Runs before the cap is known, so it's not reserved up front.",
    effect: "Difficulty and level pick the solver tier. A low-confidence reading or a damaged photo moves the question up a tier.",
  },
  {
    group: "LLM · Solver",
    id: "solver",
    name: "Solver",
    summary: "Writes the step-by-step worked solution and final answer. It streams to the student as it is written.",
    feature: "The solution itself",
    when: "After intake, for every academic question. The tier is picked from intake's tags (see each tier below).",
    input: "Photo plus transcript, the classification, and the diagram rules when a figure would help.",
    output: "Streamed JSON: steps, final answer, MCQ choice, and briefs for diagrams it wants drawn.",
    needs: ["vision", "structured", "reasoning"],
    budget:
      "Per-question cap, minus what diagrams and the checker might need. A tier's target spend limits the first attempt so the budget can still cover a re-solve.",
    effect: "If a model returns malformed output, the next model in the chain retries it with whatever budget is left.",
  },
  {
    group: "LLM · Checker",
    id: "checker",
    name: "Checker",
    summary: "Solves the question again on its own from the transcript, then compares its answer with the solver's.",
    feature: "The “a second model agreed” note on the answer",
    when: "Fast and standard tiers only, for MCQ or numerical answers, when intake read the photo with confidence ≥ 0.6.",
    input: "Text only: the transcribed question, options, and the solver's final answer. It never sees the solver's working.",
    output: "Agrees / disagrees, its own answer, and a confidence.",
    needs: ["structured", "reasoning"],
    budget: "Reserved from the per-question cap before the solver runs, so a check is always affordable.",
    effect: "A confident disagreement triggers the re-solve. One below the threshold is shown as “unsure” and not acted on.",
  },
  {
    group: "LLM · Diagrams",
    id: "diagrams",
    name: "Diagrams",
    summary: "Draws one figure (graph, circuit, ray diagram, free-body, geometry, structure…) from a brief the solver writes for a step.",
    feature: "Figures inside the solution steps",
    when: "In parallel with the solve, as soon as a step that asked for a figure is finished. Only when intake said a visual helps.",
    input: "Photo, question, the step's title and body, the diagram type, and the solver's brief.",
    output: "A JSON figure spec, rendered in the browser. Nothing is drawn by the model as an image.",
    needs: ["vision", "structured"],
    budget: "Each allowed diagram is reserved from the per-question cap before the solver is planned.",
  },
];

const STUDY_ROLES: Role[] = [
  {
    group: "LLM · Tutor",
    id: "tutor",
    name: "Tutor",
    summary: "Answers doubts about a finished solution: re-explains a step more simply or in more depth, and handles free follow-up chat.",
    feature: "“Explain this step” and the doubt chat",
    when: "Whenever a student asks, on a saved solution.",
    input: "Text only: the solution plus the conversation (last 10 turns).",
    output: "Streamed markdown reply.",
    needs: [],
    budget: "Its own cap per reply, set below. Credits charged: Settings → Credits → Tutor reply.",
  },
  {
    group: "LLM · Practice",
    id: "practice",
    name: "Practice",
    summary: "Writes fresh questions like the one just solved, each with a worked solution and answer key.",
    feature: "“Practise similar” question sets",
    when: "When a student asks for a set (1–10 questions) from a solution.",
    input: "Text only: the original question, its classification and solution, and the requested count and difficulty.",
    output: "Streamed JSON question set with options, steps and keys.",
    needs: ["structured"],
    budget: "Its own cap per set of five, scaled for larger sets. Credits: Settings → Credits → Practice set.",
  },
  {
    group: "LLM · Grader",
    id: "grader",
    name: "Grader",
    summary: "Try-first mode: reads a photo of the student's own handwritten working and marks it against the reference solution.",
    feature: "The try-first review card",
    when: "When a student submits their attempt in try-first mode.",
    input: "Photo of the handwritten working, plus the question and reference solution.",
    output: "A transcript of the working, whether the final answer matches, the first wrong line and why, and what the student did well.",
    needs: ["vision", "structured", "reasoning"],
    budget: "Its own cap per check, set below. Unreadable photos are refunded. Credits: Settings → Credits → Try-first check.",
  },
];

/** The solver's sub-sections, keyed by the label prefix in lib/config.ts. */
const TIERS: { prefix: string; name: string; when: string }[] = [
  { prefix: "Fast tier", name: "Fast tier", when: "Difficulty 1–2. Cross-checked when the answer is MCQ or numerical." },
  { prefix: "Standard tier", name: "Standard tier", when: "Difficulty 3, proofs and derivations. Cross-checked for MCQ / numerical." },
  { prefix: "Hard tier", name: "Hard tier", when: "Difficulty 4–5 and JEE Advanced. Gets whatever budget is left; not cross-checked." },
  { prefix: "Re-solve", name: "Re-solve", when: "Only after a confident checker disagreement. Its answer replaces the first one." },
];

const SEGMENTS = [
  { id: "solve", label: "Solving a question" },
  { id: "study", label: "Study tools" },
  { id: "catalog", label: "Model catalogue" },
];

/* ------------------------------------------------------------------ page */

export default function ModelsPage() {
  const form = useSettingsForm();
  const { data, error, reload, edits, errors } = form;
  const live = useAdmin<{ models: LiveModel[]; fetchedAt: number }>("/api/admin/models");
  const liveById = useMemo(() => new Map((live.data?.models ?? []).map((m) => [m.id, m])), [live.data]);

  const llmKeys = useMemo(
    () => new Set([CATALOG_KEY, ...(data?.settings ?? []).filter((s) => s.group.startsWith("LLM")).map((s) => s.key)]),
    [data],
  );
  const dirtyRoles = new Set(
    Object.keys(edits).map((k) => (k === CATALOG_KEY ? "catalog" : (data?.settings.find((s) => s.key === k)?.group ?? ""))),
  );

  return (
    <>
      <PageTitle
        title="Models"
        sub="Which LLM does each job, and how much it may think and spend. A value set here beats the server's environment, which beats the built-in default. Changes apply to new requests within seconds."
      />
      <ErrorNote error={error} retry={reload} />

      <nav aria-label="Model sections" className="sticky top-0 z-10 -mx-4 mb-8 border-b border-rule bg-paper/95 px-4 py-2.5 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="scroll-x flex gap-x-5 gap-y-1 overflow-x-auto font-sans text-sm">
          {SEGMENTS.map((seg) => (
            <a key={seg.id} href={`#${seg.id}`} className="whitespace-nowrap font-medium text-ink hover:text-work">
              {seg.label}
            </a>
          ))}
          <span className="hidden text-rule sm:inline">|</span>
          {[...SOLVE_ROLES, ...STUDY_ROLES].map((r) => (
            <a key={r.id} href={`#${r.id}`} className="flex items-center gap-1 whitespace-nowrap text-ink-2 hover:text-work">
              {r.name}
              {dirtyRoles.has(r.group) ? <span className="h-1.5 w-1.5 rounded-full bg-work" aria-label="unsaved changes" /> : null}
            </a>
          ))}
        </div>
      </nav>

      {data ? (
        <>
          <Segment
            id="solve"
            title="Solving a question"
            lead="Every photo or typed question goes through these models in order. All of them share one budget, the per-question spend cap in Settings → Limits. Each call reserves its worst-case cost before it starts, so parallel calls can never overspend between them."
          >
            <PipelineStrip />
            {SOLVE_ROLES.map((r, i) => (
              <RoleCard key={r.id} role={r} step={i + 1} form={form} live={liveById} />
            ))}
          </Segment>

          <Segment
            id="study"
            title="Study tools"
            lead="These run on a solution the student already has. Each has its own spend cap, separate from the per-question budget."
          >
            {STUDY_ROLES.map((r) => (
              <RoleCard key={r.id} role={r} form={form} live={liveById} />
            ))}
          </Segment>

          <Segment
            id="catalog"
            title="Model catalogue"
            lead="Every model the roles above may use, with its price. The budget planner sizes each call from these prices before it runs, so keep them close to OpenRouter's. Billing records the real cost OpenRouter reports."
          >
            <CatalogEditor
              rows={data.catalog.models}
              draft={form.catalog}
              source={CATALOG_KEY in edits ? (edits[CATALOG_KEY] === "" ? "default" : "admin") : data.catalog.source}
              changed={CATALOG_KEY in edits}
              error={errors[CATALOG_KEY]}
              live={live}
              liveById={liveById}
              onChange={(next) => form.edit(CATALOG_KEY, JSON.stringify(next))}
              onResetBuiltin={() => form.edit(CATALOG_KEY, "")}
            />
          </Segment>

          <SaveBar form={form} scope={(k) => llmKeys.has(k)} />
        </>
      ) : null}
    </>
  );
}

/* -------------------------------------------------------------- segments */

function Segment({ id, title, lead, children }: { id: string; title: string; lead: string; children: ReactNode }) {
  return (
    <section id={id} className="mb-12 scroll-mt-16">
      <div className="mb-5 border-b border-rule pb-3">
        <h2 className="font-sans text-xl font-semibold tracking-tight text-ink">{title}</h2>
        <p className="mt-1.5 max-w-3xl font-sans text-sm leading-relaxed text-ink-2">{lead}</p>
      </div>
      <div className="flex flex-col gap-6">{children}</div>
    </section>
  );
}

function PipelineStrip() {
  const step = (n: string, label: string, sub: string) => (
    <div className="min-w-[8.5rem] flex-1 rounded-lg border border-rule bg-card px-3.5 py-3">
      <p className="font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">{n}</p>
      <p className="font-sans text-sm font-semibold text-ink">{label}</p>
      <p className="font-sans text-xs text-ink-2">{sub}</p>
    </div>
  );
  const arrow = <span className="hidden self-center font-mono text-ink-2 md:block">→</span>;
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-stretch" aria-label="Solve pipeline">
      {step("1", "Intake", "read and tag the photo")}
      {arrow}
      {step("2", "Solver", "fast, standard or hard")}
      {arrow}
      <div className="flex flex-1 flex-col gap-2 md:min-w-[12rem]">
        {step("3", "Checker", "re-derives the answer")}
        {step("4", "Diagrams", "drawn in parallel")}
      </div>
      {arrow}
      {step("↺", "Re-solve", "only on a confident disagreement")}
    </div>
  );
}

/* ------------------------------------------------------------- role card */

/** Splits a role's settings into the sub-sections shown inside its card. */
function sectionOf(s: SettingView): "model" | "tokens" | "behaviour" | "spend" {
  if (s.kind === "model" || s.kind === "models") return "model";
  if (s.kind === "usd") return "spend";
  if (/MAX_DIAGRAMS|MIN_CONFIDENCE/.test(s.key)) return "behaviour";
  return "tokens";
}

const SECTION_TITLE = {
  model: "Model and fallbacks",
  tokens: "Tokens and reasoning",
  behaviour: "Behaviour",
  spend: "Spend",
};

function RoleCard({ role, step, form, live }: { role: Role; step?: number; form: SettingsForm; live: Map<string, LiveModel> }) {
  const items = form.byGroup.get(role.group) ?? [];
  const value = (s: SettingView) => form.edits[s.key] ?? s.value;

  // Every model this role may reach, for the capability warnings.
  const chain = [...new Set(items.flatMap((s) => (s.kind === "model" ? [value(s)] : s.kind === "models" ? parseList(value(s)) : [])))];
  const warnings: string[] = [];
  for (const id of chain) {
    const m = live.get(id);
    const missing = role.needs.filter((n) => m && !m[n]);
    if (missing.length) warnings.push(`${id} lacks ${missing.map((n) => NEED_LABEL[n].toLowerCase()).join(", ")}`);
    if (form.catalog[id]?.ignoresCap) warnings.push(`${id} ignores max_tokens, so the planner will skip it`);
  }

  const isSolver = role.id === "solver";

  return (
    <article id={role.id} className="scroll-mt-16 rounded-xl border border-rule bg-card">
      <header className="border-b border-rule px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {step ? (
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-work font-mono text-sm text-work">
                {step}
              </span>
            ) : null}
            <div>
              <h3 className="font-sans text-lg font-semibold text-ink">{role.name}</h3>
              <p className="mt-0.5 max-w-3xl font-sans text-sm leading-relaxed text-ink-2">{role.summary}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {role.needs.length ? role.needs.map((n) => <Badge key={n}>{NEED_LABEL[n]}</Badge>) : <Badge>Text only</Badge>}
          </div>
        </div>

        <dl className="mt-5 grid gap-x-8 gap-y-3 font-sans text-sm sm:grid-cols-2">
          <Fact label="Student sees">{role.feature}</Fact>
          <Fact label="Runs">{role.when}</Fact>
          <Fact label="Sends the model">{role.input}</Fact>
          <Fact label="Gets back">{role.output}</Fact>
          <Fact label="Paid from">{role.budget}</Fact>
          {role.effect ? <Fact label="Effect">{role.effect}</Fact> : null}
        </dl>

        {warnings.length ? (
          <ul className="mt-4 rounded-lg border border-mark bg-mark-soft px-3.5 py-2.5 font-sans text-sm text-ink">
            {warnings.map((w) => (
              <li key={w}>⚠ {w}</li>
            ))}
          </ul>
        ) : null}
      </header>

      <div className="px-5 py-5 sm:px-6">
        {isSolver ? (
          <div className="grid gap-5 lg:grid-cols-2">
            {TIERS.map((t) => {
              const tierItems = items.filter((s) => s.label.startsWith(`${t.prefix} · `));
              return (
                <div key={t.prefix} className="rounded-lg border border-rule p-4 sm:p-5">
                  <h4 className="font-sans text-base font-semibold text-ink">{t.name}</h4>
                  <p className="mb-4 mt-0.5 font-sans text-xs leading-relaxed text-ink-2">{t.when}</p>
                  <div className="flex flex-col gap-5">
                    {tierItems.map((s) => (
                      <Field key={s.key} {...form.fieldProps(s)} label={s.label.slice(t.prefix.length + 3).replace(/^./, (c) => c.toUpperCase())} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {(["model", "tokens", "behaviour", "spend"] as const).map((sec) => {
              const secItems = items.filter((s) => sectionOf(s) === sec);
              if (!secItems.length) return null;
              return (
                <div key={sec}>
                  <h4 className="mb-3 font-mono text-[0.6875rem] uppercase tracking-wider text-ink-2">{SECTION_TITLE[sec]}</h4>
                  <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
                    {secItems.map((s) => (
                      <Field key={s.key} {...form.fieldProps(s)} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="font-mono text-[0.625rem] uppercase tracking-wider text-ink-2">{label}</dt>
      <dd className="mt-0.5 leading-relaxed text-ink">{children}</dd>
    </div>
  );
}

/* -------------------------------------------------------------- catalogue */

const drifted = (planned: number, live: number | null) => live != null && Math.abs(live - planned) / Math.max(planned, 1e-9) > 0.05;
const MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i;

function CatalogEditor({
  rows,
  draft,
  source,
  changed,
  error,
  live,
  liveById,
  onChange,
  onResetBuiltin,
}: {
  rows: CatalogRow[];
  draft: Record<string, ModelEntry>;
  source: Source;
  changed: boolean;
  error?: string;
  live: { data: { models: LiveModel[] } | null; error: string | null };
  liveById: Map<string, LiveModel>;
  onChange: (next: Record<string, ModelEntry>) => void;
  onResetBuiltin: () => void;
}) {
  const usedBy = useMemo(() => new Map(rows.map((r) => [r.id, r.usedBy])), [rows]);
  const [adding, setAdding] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const update = (id: string, patch: Partial<ModelEntry>) => onChange({ ...draft, [id]: { ...draft[id], ...patch } });
  const remove = (id: string) => onChange(Object.fromEntries(Object.entries(draft).filter(([k]) => k !== id)));
  const num = (v: string) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const add = () => {
    const id = adding.trim();
    setAddError(null);
    if (!MODEL_ID.test(id)) return setAddError("Use an OpenRouter id, like vendor/model.");
    if (draft[id]) return setAddError("Already in the catalogue.");
    const m = liveById.get(id);
    onChange({ ...draft, [id]: { in: m?.in ?? 0, out: m?.out ?? 0 } });
    setAdding("");
  };

  const ids = Object.keys(draft);
  const pick = liveById.get(adding.trim());

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-sans text-sm text-ink-2">
          {ids.length} model{ids.length === 1 ? "" : "s"}
          {live.data ? ` · live prices from OpenRouter` : live.error ? ` · live prices unavailable (${live.error})` : " · loading live prices…"}
        </p>
        <span className="flex items-center gap-2">
          <SourceBadge changed={changed} source={source} />
          {!changed && source === "default" ? <Badge>built-in</Badge> : null}
          {source !== "default" || changed ? (
            <button type="button" className={btnGhostCls} onClick={onResetBuiltin}>
              Reset to built-in
            </button>
          ) : null}
        </span>
      </div>
      {error ? <p className="rounded-lg border border-mark bg-mark-soft px-4 py-3 font-sans text-sm text-ink">{error}</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {ids.map((id) => {
          const e = draft[id];
          const l = liveById.get(id);
          const used = usedBy.get(id) ?? [];
          const drift = l && (drifted(e.in, l.in) || drifted(e.out, l.out));
          return (
            <div key={id} className="flex flex-col gap-4 rounded-xl border border-rule bg-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-all font-mono text-sm text-ink">{id}</p>
                  {l?.name ? <p className="font-sans text-xs text-ink-2">{l.name}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {l ? (
                      <>
                        <Badge>{l.vision ? "vision" : "text only"}</Badge>
                        {!l.structured ? <Badge tone="mark">no structured output</Badge> : null}
                        {!l.reasoning ? <Badge tone="mark">no reasoning control</Badge> : null}
                        {l.context ? <Badge>{Math.round(l.context / 1000)}k context</Badge> : null}
                      </>
                    ) : live.data ? (
                      <Badge tone="mark">not on OpenRouter</Badge>
                    ) : null}
                    {e.ignoresCap ? <Badge tone="mark">ignores max_tokens</Badge> : null}
                  </div>
                </div>
                <button
                  type="button"
                  className={btnDangerCls}
                  disabled={used.length > 0}
                  title={used.length ? "Point the roles that use it elsewhere first" : "Remove from the catalogue"}
                  onClick={() => remove(id)}
                >
                  Remove
                </button>
              </div>

              <div className="flex flex-wrap items-end gap-4">
                {(["in", "out"] as const).map((k) => (
                  <label key={k} className="flex flex-col gap-1 font-sans text-xs text-ink-2">
                    {k === "in" ? "Input $ / M tokens" : "Output $ / M tokens"}
                    <input
                      inputMode="decimal"
                      defaultValue={e[k]}
                      key={`${id}-${k}-${e[k]}`}
                      onBlur={(ev) => num(ev.target.value) !== e[k] && update(id, { [k]: num(ev.target.value) })}
                      className={`${inputCls} w-32 py-2 font-mono`}
                    />
                  </label>
                ))}
                <div className="flex flex-col gap-1 font-sans text-xs text-ink-2">
                  OpenRouter now
                  <span className={`py-2 font-mono text-sm ${drift ? "text-mark" : "text-ink-2"}`}>
                    {l ? `${money(l.in)} / ${money(l.out)}` : "—"}
                    {drift && l.in != null && l.out != null ? (
                      <button type="button" className="ml-2 font-sans text-xs text-work hover:underline" onClick={() => update(id, { in: l.in!, out: l.out! })}>
                        use these
                      </button>
                    ) : null}
                  </span>
                </div>
              </div>

              <label className="flex items-start gap-2 font-sans text-sm text-ink">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={!!e.ignoresCap}
                  onChange={(ev) => update(id, { ignoresCap: ev.target.checked || undefined })}
                />
                <span>
                  Ignores max_tokens
                  <span className="block text-xs text-ink-2">Seen overrunning its output cap. The planner never routes to it, since no budget can bound it.</span>
                </span>
              </label>

              <div className="border-t border-rule pt-3 font-sans text-xs text-ink-2">
                <span className="font-mono text-[0.625rem] uppercase tracking-wider">Used by</span>
                <p className="mt-1 text-sm text-ink">{used.length ? used.join(" · ") : <span className="text-ink-2">Not used by any role</span>}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-dashed border-rule bg-card p-5">
        <label htmlFor="add-model" className="font-sans text-base font-semibold text-ink">
          Add a model
        </label>
        <p className="mt-0.5 font-sans text-sm text-ink-2">
          Pick from OpenRouter&apos;s list and the prices fill in. Intake, the solver, diagrams and the grader need image input; every role
          except the tutor needs structured output.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            id="add-model"
            list="openrouter-models"
            value={adding}
            placeholder="vendor/model"
            onChange={(e) => setAdding(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            className={`${inputCls} w-96 max-w-full py-2 font-mono text-sm`}
          />
          <datalist id="openrouter-models">
            {(live.data?.models ?? [])
              .filter((m) => !draft[m.id])
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} — {money(m.in)}/{money(m.out)}
                </option>
              ))}
          </datalist>
          <button type="button" className={`${btnGhostCls} py-2`} disabled={!adding.trim()} onClick={add}>
            Add to catalogue
          </button>
        </div>
        <p className="mt-2 font-sans text-xs text-ink-2">
          {addError ? <span className="text-mark">{addError} </span> : null}
          {pick
            ? `${pick.name}: ${money(pick.in)} in / ${money(pick.out)} out per M · ${pick.vision ? "vision" : "text only"}${pick.structured ? "" : " · no structured output"}${pick.reasoning ? "" : " · no reasoning control"}.`
            : live.data
              ? `${live.data.models.length} models available.`
              : null}
        </p>
      </div>
    </>
  );
}
