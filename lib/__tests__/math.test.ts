import { describe, expect, it } from "vitest";
import { ensureMath, normalizeMathDelimiters } from "../../components/MathMarkdown";

/** The exact order MathInline applies them in. */
const renderInline = (s: string) => ensureMath(normalizeMathDelimiters(s));

/**
 * These guard two behaviours that fail silently and look like model problems
 * when they are actually rendering problems.
 */

describe("normalizeMathDelimiters", () => {
  it("re-fences single-line $$ so it parses as DISPLAY math", () => {
    // remark-math only treats `$$` as display when the fences are on their own
    // lines. Models write `$$a = b$$` inline, and without this every display
    // equation renders jammed into the paragraph.
    expect(normalizeMathDelimiters("Before\n\n$$a = b$$\n\nAfter")).toBe(
      "Before\n\n$$\na = b\n$$\n\nAfter",
    );
  });

  it("re-fences two adjacent display equations separately", () => {
    expect(normalizeMathDelimiters("$$a=1$$\n$$b=2$$")).toBe("$$\na=1\n$$\n$$\nb=2\n$$");
  });

  it("leaves already-fenced display math alone", () => {
    const src = "$$\na = b\n$$";
    expect(normalizeMathDelimiters(src)).toBe(src);
  });

  it("does not touch inline math", () => {
    expect(normalizeMathDelimiters("the value $x^2$ here")).toBe("the value $x^2$ here");
  });

  it("converts LaTeX's own display delimiters", () => {
    expect(normalizeMathDelimiters("\\[a = b\\]")).toBe("$$\na = b\n$$");
  });

  it("converts LaTeX's own inline delimiters", () => {
    expect(normalizeMathDelimiters("value \\(x^2\\) here")).toBe("value $x^2$ here");
  });

  it("converts a fenced math code block", () => {
    expect(normalizeMathDelimiters("```math\na = b\n```")).toContain("$$");
  });

  it("unwraps an equation environment KaTeX cannot parse", () => {
    expect(normalizeMathDelimiters("\\begin{equation}E = mc^2\\end{equation}")).toContain("E = mc^2");
  });
});

describe("ensureMath", () => {
  it("wraps a bare LaTeX answer so it does not print as source", () => {
    expect(ensureMath("f \\approx 6.8\\ \\text{N}")).toBe("$f \\approx 6.8\\ \\text{N}$");
  });

  it("leaves already-delimited LaTeX untouched", () => {
    expect(ensureMath("$m = 2.0\\ \\text{kg}$")).toBe("$m = 2.0\\ \\text{kg}$");
  });

  it("leaves plain prose untouched", () => {
    expect(ensureMath("The block slides down the incline")).toBe(
      "The block slides down the incline",
    );
  });

  it("leaves a plain number untouched", () => {
    expect(ensureMath("6.8 N")).toBe("6.8 N");
  });

  it("handles an empty string", () => {
    expect(ensureMath("   ")).toBe("");
  });
});

describe("inline pipeline order", () => {
  it("keeps a \\(…\\) answer inline instead of promoting it to a display block", () => {
    // Observed from grok-4.7: the final answer came back as `\\(\\dfrac{\\pi}{4}\\)`.
    // Wrapping before normalising produced `$$…$$`, centring the answer bar.
    expect(renderInline("\\(\\dfrac{\\pi}{4}\\)")).toBe("$\\dfrac{\\pi}{4}$");
  });

  it("still wraps a bare LaTeX answer", () => {
    expect(renderInline("f \\approx 6.8\\ \\text{N}")).toBe("$f \\approx 6.8\\ \\text{N}$");
  });

  it("leaves a delimited answer untouched", () => {
    expect(renderInline("$x = 5$")).toBe("$x = 5$");
  });

  it("leaves plain prose untouched", () => {
    expect(renderInline("The block slides")).toBe("The block slides");
  });
});
