/**
 * What a symbol-bar button does to the typed question.
 *
 * Every LaTeX insert has to land inside `$…$` exactly once, or the preview
 * shows raw syntax: `^{2}` typed after plain `x` renders as the literal text
 * "^{2}", and `$\pi$` dropped inside an existing `$…$` closes it early.
 */

export type SymbolKind = "plain" | "math" | "script";

export interface SymbolEdit {
  value: string;
  /** Selection to set afterwards; equal ends put a caret. */
  selStart: number;
  selEnd: number;
}

/** True when position `pos` sits inside an open `$…$` span (`\$` is a literal dollar). */
export function insideMath(value: string, pos: number): boolean {
  let open = false;
  for (let i = 0; i < pos; i++) {
    if (value[i] === "\\") {
      i++;
      continue;
    }
    if (value[i] === "$") open = !open;
  }
  return open;
}

/**
 * @param insert For "math", the LaTeX *without* dollars; for "script", the
 *   script itself (`^{2}` or `_{1}`); for "plain", literal text.
 * @param caret For "math", where the caret goes within `insert` (default: end).
 */
export function applySymbol(
  value: string,
  a: number,
  b: number,
  kind: SymbolKind,
  insert: string,
  caret?: number,
): SymbolEdit {
  const before = value.slice(0, a);
  const after = value.slice(b);

  if (kind === "plain") {
    const pos = a + insert.length;
    return { value: before + insert + after, selStart: pos, selEnd: pos };
  }

  // Right after a closing `$` (or right before an opening one), join that
  // span rather than opening a new one: `$a$$b$` would put `$$` side by side,
  // which remark-math reads as a display-maths fence.
  if (a === b && a > 0 && value[a - 1] === "$" && value[a - 2] !== "\\" && insideMath(value, a - 1)) {
    // Lift the closing `$`, insert inside the now-open span, then close it
    // again after whatever was inserted.
    const opened = value.slice(0, a - 1) + value.slice(a);
    const inner = applySymbol(opened, a - 1, a - 1, kind, insert, caret);
    const closeAt = a - 1 + (inner.value.length - opened.length);
    return { ...inner, value: `${inner.value.slice(0, closeAt)}$${inner.value.slice(closeAt)}` };
  }

  const inMath = insideMath(value, a);

  if (kind === "math") {
    const text = inMath ? insert : `$${insert}$`;
    const pos = a + (inMath ? 0 : 1) + (caret ?? insert.length);
    return { value: before + text + after, selStart: pos, selEnd: pos };
  }

  // A script: select the digit so typing replaces it (x² → x³ is one keystroke).
  const digitAt = insert.indexOf("{") + 1;
  if (inMath) {
    const pos = a + digitAt;
    return { value: before + insert + after, selStart: pos, selEnd: pos + 1 };
  }

  // Outside maths the script needs a base: the selection, else the term just
  // before the caret, else a placeholder x. Base and script go into one span.
  let base = value.slice(a, b);
  let start = a;
  if (!base) {
    const m = before.match(/(\([^()]*\)|[A-Za-z0-9]+)$/);
    if (m) {
      base = m[1];
      start = a - base.length;
    }
  }
  if (!base) {
    const text = `$x${insert}$`;
    return { value: before + text + after, selStart: a + 1, selEnd: a + 2 };
  }
  const text = `$${base}${insert}$`;
  const pos = start + 1 + base.length + digitAt;
  return { value: value.slice(0, start) + text + after, selStart: pos, selEnd: pos + 1 };
}
