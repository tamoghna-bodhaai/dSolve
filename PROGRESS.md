# dSolve — progress and what's left

Last updated: **24 November 2026**

Where the project started, what has been built, what is verified, and what
still has to exist before this is a finished application that real students
use. `ROADMAP.md` is the student's-eye view of the features; this file is the
engineering view, and includes the plumbing a student never sees.

---

## 1. The arc so far

| Milestone | What it added | State |
|---|---|---|
| **M0 · The solve pipeline** | Photo → intake → routed solver → diagram agents → checker, streamed as NDJSON. Per-answer dollar budget, model fallbacks, ten diagram renderers, light/dark. | done |
| **M1 · Saved solutions** | History in the browser (IndexedDB), day groups, search, subject filter, `/s/<id>`. | superseded by M4 |
| **M2 · Asking "why?"** | "Explain this step" (simpler / deeper), follow-up doubts, both on their own budget. `/api/tutor`. | done |
| **M3 · Practice** | "Practise similar": 1/3/5 fresh questions, chosen difficulty and format, browser-side marking with JEE-style partial credit, "Concepts & formulas used". `/api/practice`. | done |
| **M4 · Accounts, credits, admin** | Postgres, admin-issued logins, a fixed credit price per action with a ledger, server-side history, a full admin panel, layered settings. | done |
| **M5 · Guided intake** | Instruction box ("only Q3, Q5 and Q7", "explain in Hinglish"), crop and rotate, typed input with a symbol bar, editable intake transcript that re-solves. | done (PDF upload open) |
| **M6 · Try it first** | The solution is withheld until the student photographs their own working; it is marked line by line against the hidden solution; free hint; "I'm stuck". | done (step-by-step reveal open) |
| **M7 · dSolve Live** | `/live`: the camera follows working on paper, the first wrong line is marked as it appears, a phone can be the camera for a laptop, hints come unasked at a mistake or a long pause. | built; checked with real models on rendered pages (4 Dec 2026), **not yet on real handwriting or a real phone** |

Before M4 the app was **anonymous**: history lived only in the browser, the
only spending control was an in-memory per-IP token bucket, and nobody could
see what was being solved or what it cost. That is the single biggest
difference between the previous state and now.

---

## 2. Where we stand right now

### 2.1 Size and shape

| | |
|---|---|
| Source | ~17,900 lines of TypeScript / TSX / SQL (~1,850 of it tests) |
| Pages | 16 (7 student, 8 admin, 2 dev) |
| API routes | 22 |
| Components | 40 |
| `lib/` modules | 32 |
| Tests | **280 passing**, 13 files |
| Typecheck / lint / build | clean |
| Stack | Next.js 16.4.6 (`proxy.ts`, not middleware), React 19.3, AI SDK v7 via OpenRouter, Postgres (plain SQL, `postgres` driver), Tailwind 4.3, zod 4 |

### 2.2 What a student can do today

1. Sign in with an email and a 5-digit code the admin issued.
2. Photograph a question — or crop and rotate it first, or type it with a
   symbol bar and live KaTeX preview.
3. Steer intake: "only Q3, Q5 and Q7", "just part (b)", "explain in Hinglish".
   The selection, not the page, decides what is billed.
4. Watch the solution stream in: Given, Find, Approach, steps with diagrams,
   final answer, "Why this is right", "Where people slip", "Concepts used".
5. See what intake read, correct it, and re-solve from their own text.
6. Or turn on **Try it first**: work on paper, photograph the working, get the
   first wrong line quoted back without the answer, and unlock by getting it
   right (or by giving up).
7. Ask follow-up doubts and re-explain any single step simpler or deeper.
8. Generate fresh practice on the same concept, attempt it, get marked.
9. Reopen anything from `/history` on any device they are signed in on.
10. See their credit balance in the header and the price before every action.

### 2.3 What the admin can do today

`/admin`, behind an email + a 12-character-minimum code held only in env:

- **Overview** — spend, requests, failure rate, p50/p95, cost per model,
  try-first outcomes, what is running right now, recent errors; polls every 10 s.
- **Students** — create (code shown once), reissue a code, grant or deduct
  credits with a reason, pause, sign out everywhere; per-student solves,
  ledger and usage.
- **Solves** — any solve unredacted, with every model call, its tokens, cost
  and latency, plus the doubts, practice sets and try-first attempts on it.
- **Usage log** — filterable, with CSV export.
- **Settings** — prices, spend caps, rate limits, the concurrency cap and
  every model id, live. A saved value beats the env var, which beats the code
  default; models must be in the priced table. Other servers pick it up in 30 s.
- **Audit log** — every admin action.

### 2.4 Data model

Nine tables in `db/migrations/001_init.sql`: `users`, `sessions`,
`login_failures`, `solves`, `attempts`, `usage_events`, `credit_ledger`,
`settings`, `audit_log`. Every student-facing query is scoped by user id in
the SQL itself.

A charge is one conditional `UPDATE … WHERE credits >= n` in the same
transaction as its ledger row, so two requests cannot both spend the last
credit and the balance always reconciles with its history. Failures refund.

### 2.5 Measured cost and latency (24 Nov 2026, real OpenRouter calls)

| Action | Cost | Time |
|---|---|---|
| Solve, default solver | $0.010–0.019 per answer | 20–35 s |
| Solve, no question found (intake only) | $0.001 | 6 s |
| Try-first marking | ~$0.007 | 11–13 s |
| Practice set, 3 multi-correct | ~$0.014 | ~24 s |
| Guided intake selecting one of two questions | $0.008–0.013 | — |

Credits: 1 per question solved, 1 per try-first check, 1 per 5 practice
questions, tutor replies free. So one credit currently costs roughly **1–2
cents of model spend**.

### 2.6 Verified, and not verified

**Verified end to end** on a production build with a scratch Postgres, against
real models: signed-out redirects and 401s; admin login (bad code refused,
case-insensitive email); student creation → login → balance; a student
refused by the admin API; a price change applying to the very next request; an
unpriced model refused; guided intake billing one credit for one selected
question; a Hinglish typed question; try-first withholding every solution
event from the browser and the redacted read returning no steps; a wrong
attempt marked incorrect with the exact wrong line quoted and no answer
leaked; a corrected attempt unlocking; 0 credits → a clear 402; an automatic
refund after a network failure; admin totals reconciling with what happened.

**Not verified:**
- **No visual pass in a browser.** Every page returns 200; none of the new
  screens (login, the eight admin pages, the compose and try-first components)
  has been looked at by a human or a screenshot.
- **No real-device mobile pass**, which matters most — the app is used
  one-handed on a phone.
- **No parallel-isolation test of the credit race.** The test Postgres is
  PGlite on a single connection; the SQL is real but row locking is not
  exercised.
- **No end-to-end browser tests** at all.
- **Nothing has been deployed.** It has only ever run on localhost.

---

## 3. What is left

Grouped by what blocks what, not by how interesting it is.

### A · Blocking real students (not features — plumbing)

| # | Item | Why it blocks |
|---|---|---|
| A1 | **Put the project in git.** The working directory is not a repository — there is no history, no branch, no way to revert a bad change or review a diff. | One `rm` from losing everything. |
| A2 | **Deploy it.** Pick a host (Vercel + a managed Postgres is the shortest path), get `DATABASE_URL`, the admin env vars and `OPENROUTER_API_KEY` in, run the migration, and put it on a domain over HTTPS. | Nothing reaches a student until this exists. |
| A3 | **Database backups and a restore drill.** Credits are money; the ledger is the only record. | A lost database is lost balances. |
| A4 | **A spend ceiling the app enforces on itself** — a daily per-student and a global daily USD cap, refusing with a clear message when hit, and an alert. Today the only ceiling is per request. | A loop or a shared code can run up a real bill overnight. |
| A5 | **Error tracking and uptime alerting** (Sentry or similar). The admin page shows errors only while someone is looking at it. | Silent failures. |
| A6 | **Getting the code to the student.** Today the admin reads a 5-digit code off the screen and must pass it on by hand. Needs at minimum email delivery; ideally a self-serve "forgot my code". | Doesn't scale past a handful of students, and a lost code is an admin ticket. |
| A7 | **Credit top-ups.** Credits are granted by hand in the panel. No purchase flow, so no revenue and no self-service. | Decide: hand-granted (a school or tuition centre buys in bulk) or a payment gateway. |
| A8 | **Privacy, terms and data deletion.** The users are mostly minors; the app stores their photos' thumbnails, what they got wrong, and their email. Needs a policy, a retention period, and a real "delete my account and data" path. | Legal exposure, and parents will ask. |
| A9 | **Visual and mobile QA pass** on every screen built since M4, on a real phone. | See 2.6 — this is entirely unexercised. |

### B · Gaps a student will hit quickly

| # | Item | Notes |
|---|---|---|
| B1 | **PDF and screenshot upload** (ROADMAP #2) — DPPs and coaching sheets arrive as PDFs, and screenshots as odd aspect ratios. Needs page-to-image rendering and a page picker. |
| B2 | **Check a typed answer only** (ROADMAP #3) — try-first currently demands a photo of the working. Many students just want to check their final answer. Cheap to add: the grader already compares answers. |
| B3 | **Reveal one step at a time** (ROADMAP #3) — the solution arrives whole; a student who wants a nudge gets the lot. |
| B4 | **Public share links** (ROADMAP #6) — `/s/<id>` works only for its owner. Sharing with a friend or a teacher is how this spreads. |
| B5 | **Export a solution or practice set to PDF** (ROADMAP #6) — for printing and for a notebook. |
| B6 | **"This is wrong" report button** (ROADMAP #7) — there is no way for a student to tell us an answer is wrong, which is also the cheapest source of eval data we could have. |
| B7 | **Full photo storage.** Only a ~10 KB thumbnail is kept, so a corrected re-solve works from text alone and the admin inspector can't see what the student actually photographed. Needs object storage (S3/R2) and a retention rule. |
| B8 | **Hindi / Hinglish interface** (ROADMAP #7) — the solver already obliges when asked; the app itself is English-only. |

### C · The untouched block: organising and revising (ROADMAP #5)

Nothing here is built, and it is what turns a solver into a study habit:

- Bookmarks, "revise later" / "got it".
- Chapter tags against the NCERT / JEE syllabus, not just a subject.
- Spaced revision — resurface a saved question to re-attempt blind.
- A weak-topics view built from what is asked and what is got wrong.

The data already exists to do this well: every solve, every try-first verdict
and every practice attempt is in Postgres. The missing pieces are a chapter
taxonomy (intake would have to tag it) and the UI.

### D · Answer quality — the part that decides whether anyone trusts it

| # | Item |
|---|---|
| D1 | **Practice answer keys are not independently checked.** This was scoped into the try-first phase and not built: a second cheap model should re-derive each practice key, and a question whose check disagrees should be dropped or downgraded to self-marked. |
| D2 | **Only MCQ and numerical answers on the cheap tiers are cross-checked.** Proofs, derivations, subjective answers and the whole hard tier go out unverified. |
| D3 | **A CAS pass (sympy) over final answers** — the obvious next verification layer, and far cheaper than another model call. |
| D4 | **A real eval set.** `fixtures/` is synthetic rendered images. There is no labelled set of genuine phone photos with known answers, so "did a prompt change make it better?" is currently unanswerable. This is the highest-leverage missing piece for quality. |
| D5 | **Escalation is weak.** A confident cross-check disagreement buys more reasoning from the *same* model, not a stronger one. Untriggered by any fixture live. |
| D6 | **Diagram geometry correctness** beyond the incline convention, which is the only one pinned in the prompt. |

### E · Scale and hardening (not yet needed, but known)

| # | Item |
|---|---|
| E1 | **Redis** — only when running more than one instance, for a global rate limit and a cross-instance "live now" view. `lib/ratelimit.ts` and `lib/inflight.ts` are the only files that change. The reasoning is in the README. |
| E2 | **Abuse: one code shared with thirty friends.** Nothing caps concurrent sessions per student or notices a code being used from many devices. |
| E3 | **Admin hardening** — the admin code is a static env value with no rotation, no 2FA and no session list. One admin, one secret. |
| E4 | **A true parallel credit-race test** against real Postgres (Docker, not PGlite), plus Playwright end-to-end tests over login → solve → try-first → unlock. |
| E5 | **CI** — tests, typecheck, lint and `check:models` on every push. Depends on A1. |
| E6 | **Accessibility audit** — keyboard paths, focus order, screen-reader labels, contrast in both themes. |
| E7 | **Installable PWA with offline access to saved solutions**, and read-aloud (ROADMAP #7). |

---

## 4. If only three things get done next

1. **A1 + A2 + A3 — git, a deployment, backups.** Everything else is
   theoretical until the app exists somewhere other than this laptop, and
   working without version control is the largest unforced risk in the project.
2. **A4 + A6 — a self-enforced spend cap and emailed codes.** The two things
   that stand between "it works" and "I can give this to twenty students
   tomorrow without watching it".
3. **D4 — a real eval set of genuine phone photos with known answers.**
   Without it, every future prompt or model change is a guess, and answer
   quality is the whole product.

After those: **B2** (check a typed answer) and **D1** (check practice keys)
are both small and both close a loop that is currently half-open.

---

## 5. Decisions needed from you

These change what gets built, and I can't pick them for you:

- **Who issues logins?** Admin-only forever (a tuition centre model), or
  self-serve signup with email verification?
- **How are credits bought?** Hand-granted in bulk to an institution, or a
  payment gateway for individual students?
- **Where does it host?** Vercel + managed Postgres, or a VPS with Docker?
  This decides A2, A3 and whether E1 (Redis) ever matters.
- **Minors' data:** how long should photos, attempts and solve history be
  kept, and does a parent get access?

---

## 6. Local setup, for reference

```sh
npm install
cp .env.local.example .env.local   # OPENROUTER_API_KEY, DATABASE_URL,
                                   # DSOLVE_ADMIN_EMAIL, DSOLVE_ADMIN_CODE (12+ chars)
docker compose up -d               # or: npm run db:dev  (PGlite, no Docker)
npm run db:migrate
npm run dev
```

Sign in at `/admin/login`, add a student under **Students** (the 5-digit code
is shown once), then sign in as that student at `/login`. Every page now
requires a session and a reachable database.

`README.md` is the engineering reference (pipeline, budget, routing, schema
constraints, known limits). `ROADMAP.md` is the student-facing feature list.
`DESIGN.md` is the palette and type rationale.
