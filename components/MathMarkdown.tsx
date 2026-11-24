"use client";

import { memo } from "react";
import Markdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";

/**
 * Renders model prose: markdown with LaTeX.
 *
 * Raw HTML is intentionally not enabled. react-markdown escapes it by default,
 * which is the whole defence against a model emitting markup into a step body —
 * do not add rehype-raw here.
 */

/**
 * remark-math only recognises `$…$` and `$$…$$`, but models mix in LaTeX's own
 * `\(…\)` and `\[…\]` freely, and a student would just see the backslashes.
 * Normalise before parsing rather than trying to prompt the habit away.
 */
export function normalizeMathDelimiters(src: string): string {
  return (
    src
      // Display first: `\[ … \]` → `$$ … $$`
      .replace(/\\\[([\s\S]*?)\\\]/g, (_m, body) => `$$${body}$$`)
      // Then inline: `\( … \)` → `$ … $`
      .replace(/\\\(([\s\S]*?)\\\)/g, (_m, body) => `$${body}$`)
      // A fenced ```math block is another common shape.
      .replace(/```math\n([\s\S]*?)```/g, (_m, body) => `$$${body}$$`)
      // Models sometimes wrap an entire display equation in \begin{equation}.
      // KaTeX has no equation environment, and the body alone renders fine.
      .replace(/\\begin\{equation\*?\}([\s\S]*?)\\end\{equation\*?\}/g, (_m, body) => `$$${body}$$`)
      // The important one. remark-math only treats `$$` as DISPLAY math when
      // the fences sit on their own lines: `$$a = b$$` written on a single
      // line parses as *inline* math, so every display equation a model writes
      // ends up jammed into the paragraph beside the prose. Re-fence any `$$`
      // span that already occupies a whole line.
      .replace(
        /(^|\n)[ \t]*\$\$([\s\S]*?)\$\$[ \t]*(?=\n|$)/g,
        (_m, lead: string, body: string) => `${lead}$$\n${body.trim()}\n$$`,
      )
  );
}

/**
 * Wraps a bare LaTeX fragment in `$…$`.
 *
 * The schema asks for several fields "as LaTeX" — the final answer above all —
 * and models supply them undelimited, because they were asked for LaTeX rather
 * than for markdown containing LaTeX. Without this the answer box prints
 * `\text{...} f \approx 6.8` verbatim, which is the worst possible place to
 * leak syntax. Plain prose is left alone.
 */
export function ensureMath(src: string): string {
  const s = src.trim();
  if (!s || s.includes("$")) return s;
  // A backslash command is an unambiguous signal; prose never contains one.
  return /\\[a-zA-Z]+/.test(s) ? `$${s}$` : s;
}

const katexOptions = {
  // A single malformed expression must degrade to visible red text, never take
  // down the render of an otherwise good solution.
  throwOnError: false,
  errorColor: "var(--mark)",
  strict: false as const,
  trust: false,
  macros: {
    // Shorthands models reach for that KaTeX does not ship.
    "\\degree": "^\\circ",
    "\\celsius": "^\\circ\\mathrm{C}",
    "\\RR": "\\mathbb{R}",
    "\\NN": "\\mathbb{N}",
    "\\ZZ": "\\mathbb{Z}",
    "\\QQ": "\\mathbb{Q}",
    "\\diff": "\\mathrm{d}",
  },
};

export const MathMarkdown = memo(function MathMarkdown({
  children,
  className = "",
}: {
  children: string;
  className?: string;
}) {
  return (
    <div className={`math-body ${className}`}>
      <Markdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[[rehypeKatex, katexOptions]]}
        components={{
          // Code fences can be arbitrarily wide; keep them off the page axis.
          pre: ({ children: c }) => (
            <pre className="scroll-x rounded-md border border-rule bg-work-soft p-3 text-[0.85em]">
              {c}
            </pre>
          ),
          h1: ({ children: c }) => <p className="font-sans font-semibold">{c}</p>,
          h2: ({ children: c }) => <p className="font-sans font-semibold">{c}</p>,
          h3: ({ children: c }) => <p className="font-sans font-semibold">{c}</p>,
        }}
      >
        {normalizeMathDelimiters(children)}
      </Markdown>
    </div>
  );
});

/** Inline-only variant for answers and single expressions. */
export const MathInline = memo(function MathInline({
  children,
  className = "",
}: {
  children: string;
  className?: string;
}) {
  return (
    <span className={`math-body inline-block ${className}`}>
      <Markdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[[rehypeKatex, katexOptions]]}
        components={{ p: ({ children: c }) => <>{c}</> }}
      >
        {ensureMath(normalizeMathDelimiters(children))}
      </Markdown>
    </span>
  );
});
