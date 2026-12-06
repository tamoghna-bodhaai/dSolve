# dSolve — Student-facing roadmap

How the app looks from the seat of a Class 6 – JEE/NEET student, what already
works, and what is missing to make it a complete study tool. Ordered by
priority.

## What already works

- Snap a question → streamed worked solution (Given, Find, Approach, steps,
  diagrams, final answer, "Why this is right", "Where people slip").
- MCQ / numerical answers independently re-derived by a second model, with an
  honest verdict.
- History: day groups, search, subject filter, per-solve URLs, sticky mobile
  answer bar.

## What is missing

### 1. Asking "why?" — the conversation ends at the answer
- [x] **"Explain this step"** on every step card — re-explains just that step,
      in simpler terms.
- [x] **Follow-up box** under the solution, with the question and solution as
      context ("what if friction were present?", "is there a shortcut?").
- [x] **Simpler / Deeper** toggles — the same question needs different detail
      for a Class 8 student and a JEE Advanced aspirant.

### 2. Fixing a misread — input is photo-only
- [x] Crop / rotate before submit; pick one question from a full page.
- [x] **Instruction box**: "only Q3, Q5 and Q7", "explain in Hinglish".
- [x] Show the intake transcript (LaTeX) and let the student edit it, then
      re-solve.
- [x] Typed / pasted input with a small maths keyboard.
- [ ] PDF and screenshot upload (DPPs, coaching sheets).

### 3. Learning, not copying — a "Try it first" mode
- [x] **Try it first**: the solution stays locked until the student uploads
      their working (or gives up); a free hint shows the approach.
- [x] **Check my working**: photograph your own handwritten attempt; the app
      points at the line where it went wrong.
- [x] **dSolve Live**: a tutor that follows your working on paper through the
      camera and marks a wrong line as you write it.
- [ ] Reveal one step at a time.
- [ ] Check a typed final answer only (no photo).

### 4. Practice after solving
- [x] **"Practise similar"** — generate fresh questions on the same concept.
      Student picks difficulty, format (original, single-correct MCQ,
      multi-correct MCQ, numerical/integer, subjective) and count.
- [x] Attempt each one, get instant marking, reveal the full solution.
- [x] **Concepts & formulas used** box on each solution.

### 5. Organising and revising
- [ ] Bookmarks, "revise later" / "got it", folders by chapter.
- [ ] Chapter tags (NCERT / JEE syllabus), not only subject.
- [ ] Spaced revision — resurface saved questions to re-attempt blind.
- [ ] Weak-topics view built from what is asked and what is got wrong.

### 6. Accounts, sync and sharing
- [x] Sign-in (admin-issued email + 5-digit code) and server-side history.
- [x] Credits per action, admin panel (students, solves, usage, settings, audit).
- [ ] Public share links (`/s/<id>` works for its owner on any device).
- [ ] Export a solution (or a practice set) to PDF.

### 7. Small things that matter
- [ ] "This is wrong" report button.
- [ ] Hindi / Hinglish explanations.
- [ ] Installable PWA with offline access to saved solutions.
- [ ] Read-aloud.
- [ ] Interactive diagrams (sliders on plots).
- [x] Visible usage limits: the credit balance in the header, and the cost before every action.

## If only three get built

1. Follow-up questions / explain this step — otherwise it is an answer key,
   not a tutor.
2. Transcript edit + crop + typed input — otherwise a bad photo is a dead end.
3. Try-first mode with check-my-answer / check-my-working — what makes it a
   study app teachers and parents recommend.

## Status

| Item | Status |
|---|---|
| 1 · Explain this step, follow-up, simpler/deeper | done |
| 4 · Practise similar, concepts & formulas | done |
| 2 · Guided intake, crop, typed input, transcript edit | done (PDF upload open) |
| 3 · Try it first, check my working | done (step-by-step reveal open) |
| 6 · Accounts, credits, admin panel | done (public share, PDF export open) |
| everything else | not started |
