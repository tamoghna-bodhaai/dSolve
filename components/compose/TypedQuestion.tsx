"use client";

import { useRef } from "react";
import { MathMarkdown } from "@/components/MathMarkdown";
import { MAX_TYPED } from "@/lib/solve-input";

/**
 * Typing a question instead of photographing it: for a question copied from
 * a PDF or a chat, or a photo that will not read. The toolbar inserts the few
 * pieces of notation a phone keyboard makes painful, and the preview shows
 * how the maths will be read before any credit is spent.
 */
const SYMBOLS: { label: string; insert: string; caret?: number; title: string }[] = [
  { label: "a/b", insert: "$\\frac{}{}$", caret: 7, title: "Fraction" },
  { label: "√", insert: "$\\sqrt{}$", caret: 7, title: "Square root" },
  { label: "x²", insert: "^{2}", title: "Power" },
  { label: "x₁", insert: "_{1}", title: "Subscript" },
  { label: "π", insert: "$\\pi$", title: "Pi" },
  { label: "θ", insert: "$\\theta$", title: "Theta" },
  { label: "°", insert: "°", title: "Degree" },
  { label: "∫", insert: "$\\int_{a}^{b} \\, dx$", caret: 8, title: "Integral" },
  { label: "Σ", insert: "$\\sum_{i=1}^{n}$", title: "Sum" },
  { label: "→", insert: "$\\rightarrow$", title: "Arrow (reactions, limits)" },
  { label: "±", insert: "±", title: "Plus-minus" },
  { label: "×", insert: "×", title: "Times" },
];

export function TypedQuestion({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const insert = (text: string, caret?: number) => {
    const el = ref.current;
    if (!el) return onChange(value + text);
    const { selectionStart: a, selectionEnd: b } = el;
    const next = value.slice(0, a) + text + value.slice(b);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = a + (caret ?? text.length);
      el.setSelectionRange(pos, pos);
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
              onClick={() => insert(s.insert, s.caret)}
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
