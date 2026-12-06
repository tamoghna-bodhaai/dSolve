# dSolve

Photograph a maths, physics or chemistry question; get the worked solution, with
diagrams. Class 6 through JEE Advanced and NEET.

## Setup

```sh
npm install
cp .env.local.example .env.local   # OPENROUTER_API_KEY, DATABASE_URL, DSOLVE_ADMIN_EMAIL, DSOLVE_ADMIN_CODE
docker compose up -d               # or: npm run db:dev  (in-process Postgres, no Docker)
npm run db:migrate
npm run dev
```

Then sign in at `/admin/login` with the admin email and code from
`.env.local`, add a student under **Students** (their 5-digit code is shown
once), and sign in as that student at `/login`.

Get a key at [openrouter.ai/keys](https://openrouter.ai/keys). The key is read
server-side only and never reaches the browser.

## How a solve works

Four agents share one request and one spending cap: **$0.05 per question** by
default (`DSOLVE_BUDGET_USD`). A photo of N questions is N answers' worth of
work, so it gets N times the cap — and N times the reasoning, output room and
diagrams — up to `DSOLVE_MAX_QUESTIONS` (default 4). Progress streams back as NDJSON, so the screen is
never dead while a hard question takes half a minute.

```
photo ──► /api/solve ──► lib/pipeline.ts runSolve()
            │
            ├─ intake     gemini-3.1-flash-lite, sees the photo          ~$0.001
            │             transcribe to LaTeX; tag subject/level/difficulty;
            │             decide whether diagrams are needed (needsVisual)
            │             └─► streamed to the client immediately
            │
            ├─ lib/router.ts   classification ──► tier ──► token limits fitted to the budget
            │
            ├─ solver     routed model, streaming; sent the image AND the transcript
            │             writes the steps; when diagrams are allowed, a step may
            │             carry a short diagram *request* instead of a drawing
            │
            ├─ diagrams   gemini-3.1-flash-lite, one call per request    ~$0.0015 each
            │             started as soon as that step finishes streaming, each
            │             sent only its own diagram type's schema
            │
            └─ checker    gemini-3.1-flash-lite, text only               ~$0.002
                          re-derives MCQ/numerical answers independently; a
                          confident disagreement buys a stronger re-solve
                          if the budget still allows it
```

### The budget

Every call reserves its worst-case cost on a per-answer `Budget`
(`lib/budget.ts`) before it starts, and settles to the cost OpenRouter reports
when it ends. Parallel diagram calls therefore cannot jointly overspend, and a
solver's `max_tokens` and reasoning allowance are derived from what is left,
priced against the most expensive model in its fallback chain. Prices live in
`lib/models.ts`; `npm run check:models` fails if they drift from OpenRouter's.

The actual cost of every call is in the `done` event (`meta.calls`,
`meta.costUsd`), shown under each solution, logged per request, and printed by
`npm run solve`.

**A model that ignores `max_tokens` cannot be budgeted**, and the planner refuses
to route to one (`IGNORES_OUTPUT_CAP` in `lib/models.ts`). This is measured, not
theoretical: `x-ai/grok-4.7` was sent a ~5,400-token cap and returned 10,795
tokens, costing $0.074 for a single answer.

### Routing

| Tier | Solver | When | Cross-checked |
|---|---|---|---|
| — | *(none)* | no question in the image | — |
| `fast` | `google/gemini-3.8-flash`, ≤2k reasoning | difficulty ≤ 2 | MCQ / numerical |
| `standard` | `google/gemini-3.8-flash`, ≤8k reasoning | difficulty 3, proofs, derivations | MCQ / numerical |
| `hard` | `google/gemini-3.8-flash`, up to the budget | difficulty ≥ 4, JEE Advanced | no |
| escalation | `google/gemini-3.8-flash`, up to the budget | the cross-check confidently disagreed | no |

Reasoning limits are per question and multiply with the question count. Every
solver call falls back to `z-ai/glm-5.3-flashx` if gemini errors or is
rate-limited.

Every tier runs the same solver model; what changes is how much reasoning it
is allowed and whether its answer is cross-checked. Escalation therefore buys
*more thinking* from the same model, not a different model — a weaker remedy
than a stronger model, and worth revisiting if disagreements turn out to be
common. The hard tier is not checked, because after a full solve there is no
budget left to act on a disagreement. Level alone no longer forces a tier — an
easy JEE Main question is still easy, and the check catches the ones that are
not.

A tier's dollar target is a preference, not a limit: a photo with several
questions needs a larger output reserve, and when the target cannot fund a
minimal solve the planner spends from the per-answer budget instead. Only the
budget itself can refuse a solve.

A question read with low confidence, or with image issues that dented the
reading, is bumped **up** one tier: a marginal photo is when the stronger model
earns its cost.

Measured on `fixtures/` (2026-11-24, cost as reported by OpenRouter):

| Solver | Cost per answer | Time end to end |
|---|---|---|
| no question (intake only) | $0.001 | 6 s |
| `google/gemini-3.8-flash` (default) | $0.010–0.019 | 20–35 s |
| `qwen/qwen3.8-flash` | $0.002–0.007 | 38–77 s |
| `openai/gpt-6-luna` | $0.002–0.004 | 11–24 s |
| `z-ai/glm-5.3-flashx` (fallback) | $0.003–0.008 | 15–23 s |
| `z-ai/glm-5.3-flash` | $0.002–0.007 | 16–26 s |

Both GLMs answered every legible fixture correctly and drew the diagrams
intake asked for. glm-5.3-flash was not chosen: on one question it wrote the
whole answer into the MCQ option field and left the answer blank, and it writes
maths as plain Unicode (π/4, √5) rather than LaTeX. The pipeline now repairs a
misplaced answer whichever model makes the mistake (`normalizeAnswer`).

GPT-6 Luna ($0.10/$0.50 per Mtok) matched gemini's answers on every legible
fixture, was faster, and cost roughly a quarter as much; on the incline it
also noticed that the friction on a *sliding* block needs μₖ, which the
question does not give. Its weakness in these runs was diagrams: it skipped
the diagram request on two of five questions whose intake asked for one. Try
it with `DSOLVE_MODEL_FAST=openai/gpt-6-luna` (and `_STANDARD`, `_HARD`). The
escalation path is covered by `lib/__tests__/pipeline.test.ts` but no fixture
triggered it live.

Every model id is overridable by a `DSOLVE_MODEL_*` env var — see
`.env.local.example`. Run `npm run check:models` after changing any of them; it
turns a stale id, a stale price or an uncapped model into a loud local failure
instead of an opaque 400 or a budget overrun in production. To try one tier on
any image: `npm run solve -- fixtures/x.jpg --tier hard`.

### Diagrams

No model draws pixels. Diagrams are drawn only when the intake decides the
question needs them (`needsVisual`); otherwise the solver is not even offered
the option. When it is, the solver writes a request — type plus a brief — and a
diagram agent turns it into a validated JSON spec: `plot2d`, `geometry`,
`vectors`, `circuit`, `ray`, `chem_structure`, `flow`, `table`, `numberline`,
`energy_level`. The browser renders that spec as SVG. The model chooses the
structure and the numbers; the app owns the pixels.

Splitting this out of the solver is what made it affordable: the full
ten-type diagram schema is ~3,700 tokens and used to ride along on every solve,
diagram or not. Each diagram agent now gets one type's schema, a few hundred
tokens, which it also fills in more reliably. At most three diagrams per answer
(two on the hard tier). A spec that fails validation renders nothing and the
step's prose carries the step.

See every renderer at **`/dev/visuals`**.

## Accounts, credits and the admin panel

Everything a student does is tied to an account in **Postgres** (`DATABASE_URL`,
plain SQL through `postgres`, migrations in `db/migrations`).

- **Students** sign in with an email and a **5-digit code** the admin issues.
  Codes are scrypt-hashed and shown to the admin exactly once. Because 5 digits
  is only 100,000 guesses, the lockout is part of the design: 5 misses locks an
  account for 15 minutes, 20 misses from one IP blocks that IP, both counted in
  Postgres, and every failure reads the same so emails can't be probed.
- **The admin** signs in at `/admin/login` with `DSOLVE_ADMIN_EMAIL` +
  `DSOLVE_ADMIN_CODE` (12+ characters; admin sign-in stays off otherwise).
  Neither is stored in the database.
- Sessions are random tokens in httpOnly cookies, stored hashed, revocable.
  `proxy.ts` only redirects signed-out page loads; every API route checks the
  session itself (`requireUser` / `requireAdmin`).

**Credits** are a fixed price per action, set in the admin panel:

| Action | Default | When |
|---|---|---|
| Solve | 1 per question | charged after intake counts the questions; refunded if the solve fails |
| Try-first check | 1 | refunded if the photo is unreadable or not an attempt |
| Practice set | 1 per 5 questions | refunded on failure |
| Tutor reply | 0 | |

A charge is one conditional `UPDATE … WHERE credits >= n`, in the same
transaction as its ledger row, so two requests can never both spend the last
credit and the balance always matches its history.

**The admin panel** (`/admin`) covers: an overview (spend, requests, failures,
p50/p95, cost per model, try-first outcomes, what's running right now, recent
errors, polling every 10 s); students (create, issue a new code, grant or deduct
credits, pause, sign out everywhere, per-student solves, ledger and usage); a
solve inspector (any solve, unredacted, with every model call, its tokens and
cost, the doubts asked, practice sets and try-first attempts); a usage log with
CSV export; settings; and an audit log of every admin action.

**Settings** are layered: a value saved in the panel beats the env var of the
same name, which beats the default in `lib/config.ts`. Prices, spend caps, rate
limits, the concurrency cap and every model are editable live. Models must be
in the priced table (`lib/models.ts`). Changes reach other servers within 30 s.

### Is Redis needed?

Not yet. Every request is a streamed model call, which is I/O-bound, so one
Node process runs hundreds at once and there is no background job to queue.
Anything that has to be correct (credits, lockouts, sessions) is in Postgres.
Load protection is in-process: one solve at a time per student,
`DSOLVE_MAX_CONCURRENT` solves per server (default 20, then a "busy, retry"
answer), and a token bucket per student. Add Redis (e.g. Upstash) when you run
several instances and need one global rate limit or one cross-instance "live"
view. `lib/ratelimit.ts` and `lib/inflight.ts` are the only places that change.

## Saved solutions

Every solve is saved on the server (`solves` table) with its full
classification, solution, routing metadata, a ~10 KB thumbnail, and the doubts,
explanations and practice sets that follow. History follows the student to any
device, and `/s/<id>` opens anywhere they're signed in. Every query is scoped by
user id in the SQL itself.

| Route | |
|---|---|
| `/` | capture (photo or typed), plus the four most recent solves |
| `/history` | the archive: day groups, search, subject filter, delete |
| `/s/<id>` | one saved solve, at its own URL |

Solutions an older build kept in the browser (IndexedDB) are offered once on
`/history` for a free import into the account.

## Guided intake

Before solving, the student can:

- **Tell dSolve what to do.** "Only Q3, Q5 and Q7", "just part (b)", "skip the
  MCQs" make intake transcribe only those questions; "explain in Hinglish" or
  "use the energy method" reach the solver. The selection decides the billed
  count. The instruction is passed delimited and capped at 300 characters, and
  can choose questions but never change what they say.
- **Crop and rotate** the photo, by dragging on it, before it's sent.
- **Type the question** instead, with a symbol bar and a live KaTeX preview.
- **Check what was read and fix it.** "What dSolve read" sits above every
  solution. Correcting it re-solves from the student's text, skipping intake,
  with the text outranking the photo.

## Try it first

With **Try it first** on, the solve runs as normal but the server forwards only
the question and coarse progress. The solution is saved locked and redacted
from every student-facing read. The student works on paper, photographs it, and
`/api/attempt` marks it against the hidden solution (`lib/attempt.ts`): what
they wrote, the first wrong line, what they did right, what to try next, and a
verdict. Correct or nearly correct work unlocks the solution, with the first
slip linked to the step that does it right. Wrong work stays locked, and the
feedback doesn't give the answer away: the prompt forbids it, and
`scrubAnswer` withholds any sentence that quotes the reference answer anyway.
"Give me a hint" (the approach, free) and "I'm stuck" (unlock) are always there.

Measured live on 2026-11-24 (gemini-3.8-flash): a working with a deliberate
expansion slip, (k−1)(k+2) = k² − k − 2, was marked incorrect with that exact
line quoted and the missing k ≠ 1 condition flagged, without the answer, in
12.7 s for about $0.007. The corrected working unlocked in 10.9 s.

## dSolve Live

`/live` follows a student's working on paper through their camera, marks the
first wrong line as it appears, and steps in with a hint at a mistake or after a
minute without a new line.

- The question goes through the ordinary try-first solve, so there is a hidden
  reference solution to check against. `/live/<id>` works for any locked solve.
- `lib/live-frames.ts` decides in the browser when a page is worth sending: new
  writing, and a still hand. Frames are read and discarded, never stored.
- `lib/live.ts` transcribes each frame with `DSOLVE_MODEL_LIVE_READER`
  (`google/gemini-3.1-flash-lite`), which never sees the answer, then judges the
  text with `DSOLVE_MODEL_LIVE` (`openai/gpt-6-luna`). A new mistake or a claimed
  finish needs a second pass to agree before it is shown, and the ruling is
  remembered. Otherwise the line is left unmarked.
- A session costs `DSOLVE_PRICE_LIVE` credits, taken at the first readable check
  or hint, and pauses at `DSOLVE_LIVE_BUDGET_USD`.
- On a laptop, a QR code makes the student's phone the camera (`/cam`, no
  sign-in: the code opens that one session, for 3 hours). On a phone, its own
  camera is used.
- The phone's video also plays on the laptop, straight between the two over
  WebRTC (`lib/live-feed.ts`). With no relay server, both must be on the same network;
  checking works either way.
- `lib/page-flatten.ts` finds the sheet of paper and straightens it. If it is
  not sure, the whole picture is sent.
- Phones allow the camera only over HTTPS. In development, run
  `npm run dev:phone` beside `npm run dev`, with the phone on the same Wi-Fi,
  and accept the certificate warning once.

Measure the checker on photos of working, as consecutive frames of one session:

```sh
npx tsx --env-file=.env.local scripts/live-smoke.ts fixtures/live/quadratic.json fixtures/live/q1.jpg fixtures/live/qb.jpg
```

The pages in `fixtures/live/` are rendered in a handwriting font. They are no
substitute for photos of real handwriting.

## After the solve: doubts and practice

A finished solution opens a **Keep going** panel, and every step gets its own
help row. Both run on their own small budget, separate from the solve's, so a
doubt asked an hour later is never refused because the solve spent its cap.

| | Route | Model | Cap (default) |
|---|---|---|---|
| Explain a step (simpler / deeper), follow-up doubts | `/api/tutor` | `DSOLVE_MODEL_TUTOR` | `DSOLVE_TUTOR_BUDGET_USD` $0.01 |
| Practise similar | `/api/practice` | `DSOLVE_MODEL_PRACTICE` | `DSOLVE_PRACTICE_BUDGET_USD` $0.06 |

**Practise similar** writes 1, 3 or 5 new questions on the same concept. The
student picks the difficulty (1–5, defaulting to the original's) and the
format: same as the original, single-correct MCQ, multi-correct MCQ, numerical,
integer type, subjective, or mixed. The schema puts each question's worked
`steps` *before* its answer key, so the key is taken from the working. Marking
happens in the browser (`lib/practice.ts`): multi-correct gets JEE Advanced
partial credit, numerical answers are accepted within the stated tolerance or
1%, and subjective answers are self-marked. A question with no usable key is
downgraded to self-marked instead of marking every answer wrong.

Practice asks for **low** reasoning effort and leaves the rest of the cap as
headroom. Measured 2026-11-24: given a reasoning `max_tokens` of 8,400,
gemini-3.8-flash spent 11,805 tokens reasoning and was cut off mid-JSON. With
low effort a 3-question multi-correct set costs ~$0.014 and takes ~24 s.

Doubts, explanations and practice sets (with the student's attempts) are saved
onto the solve's IndexedDB record, so reopening a solve from `/history` brings
them back.

`npm run study -- multi 4 3` runs both agents live against
`fixtures/study-context.json`, printing every question and its key.

## Light and dark

Three choices — light, dark, or follow the device — cycled from the header
button and kept in `localStorage`.

`lib/theme.ts` resolves "system" to a concrete value, so `data-theme` on the
root element is always `light` or `dark` and the CSS needs one override block
rather than a media query per choice. It is applied by an inline script in
`<head>` before first paint; applied after hydration instead, a stored dark
preference is a full-page white flash on every load.

Two details worth knowing before editing `app/globals.css`:

- **All three token blocks sit in one explicit `@layer base`,** and that is
  load-bearing. Left unlayered, Lightning CSS hoists the two dark blocks into
  Tailwind's own `base` layer while leaving the light `:root` unlayered — and an
  unlayered declaration beats every layer regardless of specificity, so the
  light values win even with `data-theme="dark"` set. The toggle flips the
  attribute and nothing changes colour.
- **Diagrams read `var(--…)` for their strokes** and so follow the theme for
  free. The two exceptions bake a palette into generated markup and have to be
  re-rendered: Mermaid (`FlowDiagram`) and smiles-drawer (`ChemStructure`). Both
  depend on `useResolvedTheme()` for exactly that reason, and Mermaid reads the
  live custom properties through `cssColor()` rather than holding its own copy
  of the palette.

## Commands

| | |
|---|---|
| `npm run dev` | dev server (`next dev -H 0.0.0.0` to reach it from a phone) |
| `npm run dev:phone` | HTTPS link so a phone can be the camera for a live session in development |
| `npm run db:dev` | in-process Postgres (PGlite) on port 54329, no Docker |
| `npm run db:migrate` | apply `db/migrations/*.sql` once each |
| `npm run solve -- fixtures/x.jpg` | run the whole pipeline on a local image, with per-call cost |
| `npm run solve -- fixtures/x.jpg --tier hard` | force one tier, to compare models on any image |
| `npm run check:models` | assert configured models exist, take images, and match `lib/models.ts` prices |
| `npm run study -- <format> <difficulty> <count>` | live tutor + practice run, printing every question and key |
| `npm test` | unit tests, plus auth, credits, history and admin queries against a real in-process Postgres |
| `npm run typecheck` / `npm run lint` / `npm run build` | |

`npm run solve` is the main correctness loop. It exercises the exact code path
the webapp uses with no React or streaming transport in the way, so a wrong
solution can be traced to the prompt or the schema rather than the UI.

```sh
npm run solve -- fixtures/physics-incline-jee-main.jpg
npm run solve -- fixtures/maths-integral-jee-advanced.jpg --json
```

`fixtures/` holds synthetic question images from `scripts/make-fixtures.py`.
They are a starting point, not a substitute for real phone photos — a genuine
snap brings perspective skew, uneven light, the phone's own shadow and JPEG
noise that a rendered page does not.

## Schema constraints that are not optional

Three things in `lib/schemas.ts` look like style choices and are not. Each was
learned from a live 400 that the build, the typechecker and the linter were all
perfectly happy with, and each fails only at the provider, mid-solve, for
whichever model happened to be routed to:

- **No `z.tuple()`.** It compiles to an array-valued `items`, and Alibaba
  rejects it: *"[{'type':'number'},{'type':'number'}] is not of type 'object'"*.
  Fixed-length pairs are named objects (`{min, max}`) instead.
- **No unions for the visual payload.** `z.discriminatedUnion` compiles to
  `oneOf`, and Azure rejects it: *"'oneOf' is not permitted"*. Gemini accepts the
  schema and then returns complete, well-formed JSON that fails validation. The
  payload is a flat object keyed by `type`, with the other nine slots null.
- **No validation keywords** (`minimum`, `maxLength`, `pattern`, …). Strict mode
  drops or rejects them; ranges live in `.describe()` text and are clamped in
  `normalizeClassification`.

`lib/__tests__/schema-portability.test.ts` asserts all three against the
generated JSON Schema, so a regression fails locally rather than in production.

## Known limits

- **Rate limits and the concurrency cap are per instance.** See "Is Redis
  needed?" above. Credits and lockouts are global, because they live in Postgres.
- **Only thumbnails of question photos are stored.** Re-solving a corrected
  transcript from a saved solution works from the text alone.
- **The tests' Postgres is PGlite, on one connection.** The SQL is real
  Postgres, but true parallel isolation (the credit race) relies on Postgres row
  locking and is not exercised by the suite.
- **Answers are only partly verified.** MCQ and numerical answers on the cheap
  tiers are re-derived by a second model; proofs, derivations, subjective
  answers and the hard tier are not checked. A CAS pass (sympy) over the final
  answer is still the obvious next addition.
- **The budget is only as good as `lib/models.ts`.** Planning uses list prices
  and a fixed image-token estimate; reported spend is OpenRouter's real figure.
  A provider that stops honouring `max_tokens` would break the ceiling, which
  is why `check:models` and `IGNORES_OUTPUT_CAP` exist.
- **Diagram geometry depends on the prompt.** The renderer draws exactly what
  the spec says, so a physically wrong angle renders as a physically wrong
  picture. `lib/prompts.ts` pins the incline convention explicitly (slope rises
  to the right; weight 270, normal 90 + θ, up-slope θ, down-slope 180 + θ)
  because the model does not infer it reliably. Other diagram types have had
  less exposure and may need the same treatment.
- **It is not instant.** Measured end to end: 20–35 s with the default solver,
  ~5 s of it intake. The classification chip and step-by-step streaming are
  what keep the screen honest while that runs.

Design rationale — palette, type, and the derivation spine — is in `DESIGN.md`.
