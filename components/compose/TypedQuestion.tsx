"use client";

import { useRef } from "react";
import { MathMarkdown } from "@/components/MathMarkdown";
import { MAX_TYPED } from "@/lib/solve-input";
import { type SymbolKind, applySymbol } from "@/lib/typed-math";

/**
 * Typing a question instead of photographing it: for a question copied from
 * a PDF or a chat, or a photo that will not read. The toolbar inserts the few
 * pieces of notation a phone keyboard makes painful, and the preview shows
 * how the maths will be read before any credit is spent.
 */
const SYMBOLS: { label: string; kind: SymbolKind; insert: string; caret?: number; title: string }[] = [
  { label: "a/b", kind: "math", insert: "\\frac{}{}", caret: 6, title: "Fraction" },
  { label: "√", kind: "math", insert: "\\sqrt{}", caret: 6, title: "Square root" },
  { label: "x²", kind: "script", insert: "^{2}", title: "Power" },
  { label: "x₁", kind: "script", insert: "_{1}", title: "Subscript" },
  { label: "π", kind: "math", insert: "\\pi", title: "Pi" },
  { label: "θ", kind: "math", insert: "\\theta", title: "Theta" },
  { label: "°", kind: "plain", insert: "°", title: "Degree" },
  { label: "∫", kind: "math", insert: "\\int_{a}^{b} \\, dx", caret: 7, title: "Integral" },
  { label: "Σ", kind: "math", insert: "\\sum_{i=1}^{n}", title: "Sum" },
  { label: "→", kind: "math", insert: "\\rightarrow", title: "Arrow (reactions, limits)" },
  { label: "±", kind: "plain", insert: "±", title: "Plus-minus" },
  { label: "×", kind: "plain", insert: "×", title: "Times" },
];

export function TypedQuestion({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const insert = (kind: SymbolKind, text: string, caret?: number) => {
    const el = ref.current;
    const a = el?.selectionStart ?? value.length;
    const b = el?.selectionEnd ?? value.length;
    const edit = applySymbol(value, a, b, kind, text, caret);
    onChange(edit.value.slice(0, MAX_TYPED));
    if (!el) return;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(edit.selStart, edit.selEnd);
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-hidden rounded-xl border border-rule-strong bg-card focus-within:border-work">
        <div className="scroll-x flex gap-1 overflow-x-auto border-b border-rule bg-paper px-2 py-1.5" role="toolbar" aria-label="Maths symbols">
          {SYMBOLS.map((s) => (
            <button
              key={s.label}
              type="button"
              title={s.title}
              onClick={() => insert(s.kind, s.insert, s.caret)}
              className="min-w-[2.25rem] shrink-0 rounded-md border border-rule bg-card px-2 py-1 font-serif text-sm text-ink hover:border-work hover:text-work"
            >
              {s.label}
            </button>
          ))}
        </div>
        <textarea
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, MAX_TYPED))}
          rows={6}
          autoFocus
          placeholder={"Type or paste the question.\ne.g. A block of mass 2 kg slides down a 30° incline with μ = 0.2. Find its acceleration.\n\nOptions (if any) on their own lines: (A) 2.2 m/s²  (B) 3.2 m/s² …"}
          aria-label="Your question"
          className="block w-full resize-y bg-transparent px-3 py-2.5 font-serif text-base leading-relaxed text-ink placeholder:font-sans placeholder:text-sm placeholder:text-ink-2 focus:outline-none"
        />
        <p className="flex justify-between border-t border-rule px-3 py-1.5 font-sans text-[0.6875rem] text-ink-2">
          <span>Maths in $…$ is typeset. Plain text like x^2 or 1/2 works too.</span>
          <span className="font-mono">
            {value.length}/{MAX_TYPED}
          </span>
        </p>
      </div>

      {/\$|\\[a-z]/.test(value) ? (
        <div className="rounded-lg border border-rule bg-card px-3 py-2">
          <p className="eyebrow mb-1">Preview</p>
          <MathMarkdown className="text-[0.95rem] text-ink">{value}</MathMarkdown>
        </div>
      ) : null}
    </div>
  );
}
