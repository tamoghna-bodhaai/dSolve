# dSolve — design direction

**Subject.** A student in class 6–12 or preparing for JEE/NEET photographs a question
and gets a worked solution. Usually on a mid-range Android phone, often late, usually
in a hurry. The page has one job: turn a photo into a solution you can learn from.

**Where the choices come from.** Not from SaaS convention but from the artifacts of
Indian exam prep: the question paper, the solution manual, graph-paper rough work,
blue ballpoint working, and the teacher's red pen. Red in this interface means what red
means on a marked answer sheet — *this is the authoritative bit* — so it is reserved for
the final answer and for corrections. Blue is the working/diagram colour, as it is in
every physics notebook.

## Tokens

| Role | Light | Dark | Used for |
|---|---|---|---|
| `paper` | `#F4F6F9` | `#0F121A` | page ground — cool, like engineering paper, never cream |
| `card` | `#FFFFFF` | `#161A25` | raised surfaces |
| `ink` | `#161B2E` | `#E9ECF3` | body text — ink navy, never pure black |
| `ink-2` | `#596078` | `#9BA3B8` | secondary text, labels |
| `rule` | `#DBE0E9` | `#262C3B` | hairlines, the derivation spine, graph grid |
| `mark` | `#BE3A2B` | `#FF6F5E` | the red pen: final answer, pitfalls. Nothing else. |
| `work` | `#2B55D0` | `#7A9FFF` | the blue pen: diagram strokes, links, vectors |
| `on-mark` | `#FFFFFF` | `#1A0F0D` | text on a filled `mark` ground |

Both palettes are declared in `app/globals.css`, light as the base and dark as a
remap of the same names. `on-mark` exists because the one place text sits *on*
the red — the MCQ answer letter — needs to invert between palettes: white on a
dark red in light mode, near-black on a light coral in dark mode. It was a
`dark:` utility with a hard-coded hex before, which is the kind of thing that
goes stale the moment the palette moves.

Which palette is live is a choice, not just a device setting: light, dark, or
follow the device, cycled from the header. Reading in a dark room and reading a
photographed worksheet in daylight are both normal, and the OS setting is often
wrong for one of them.

## Type

Three roles, one family — IBM Plex. Chosen for a functional reason, not a stylistic one:
KaTeX sets mathematics in Computer Modern, a serif. Inline math inside a geometric sans
paragraph always looks pasted in. IBM Plex Serif sits beside Computer Modern without a
seam, and Plex was designed for technical documents to begin with.

- **IBM Plex Serif** — solution prose. Long-form reading, and it carries inline math.
- **IBM Plex Sans** — interface chrome, buttons, headings.
- **IBM Plex Mono** — labels, units, question numbers, model names. Uppercase, tracked.

## Signature: the derivation spine

A continuous hairline down the left margin of the solution, with each step's number
sitting on it in mono, terminating in the red-ruled answer box. It is not ornament:
solution steps are a true sequence where order carries meaning, the numbers are how a
student says "where did that come from", and the rail makes the derivation legible as
one continuous object that ends somewhere definite.

Graph-paper texture appears on exactly one surface — the capture frame — where it reads
as the rough-work surface you are about to put a question on. It is not used as wallpaper.

## Restraint

Motion is functional only: steps arrive as they stream, which is information about a
process genuinely in progress. Nothing else moves. `prefers-reduced-motion` is honoured.

The theme toggle is one cycling button rather than three radios, for the same reason:
the header has to hold a wordmark, the saved-solutions link and a page action on a
375px screen, and the glyph already states which of the three is active.

Saved solutions are listed by their own thumbnail rather than by topic alone. A student
recognises their photo of a question faster than they read "quadratic equations" for the
ninth time — the photo is the distinguishing thing, the topic often is not.
