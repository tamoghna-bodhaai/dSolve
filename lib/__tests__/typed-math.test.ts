import { describe, expect, it } from "vitest";
import { applySymbol, insideMath } from "../typed-math";

const at = (value: string, kind: Parameters<typeof applySymbol>[3], insert: string, caret?: number) =>
  applySymbol(value, value.length, value.length, kind, insert, caret);

describe("insideMath", () => {
  it("tracks open and closed spans", () => {
    expect(insideMath("a $x", 4)).toBe(true);
    expect(insideMath("a $x$ b", 7)).toBe(false);
  });
  it("ignores an escaped dollar", () => {
    expect(insideMath("costs \\$5 and ", 14)).toBe(false);
  });
});

describe("applySymbol", () => {
  it("wraps a power with the term before it, selecting the exponent", () => {
    const e = at("Solve x", "script", "^{2}");
    expect(e.value).toBe("Solve $x^{2}$");
    expect(e.value.slice(e.selStart, e.selEnd)).toBe("2");
  });

  it("takes a bracketed term as the base", () => {
    expect(at("(k-1)", "script", "^{2}").value).toBe("$(k-1)^{2}$");
  });

  it("uses the selection as the base", () => {
    const e = applySymbol("v = ab", 4, 6, "script", "_{1}");
    expect(e.value).toBe("v = $ab_{1}$");
  });

  it("inserts a placeholder base when there is nothing before the caret", () => {
    const e = at("", "script", "^{2}");
    expect(e.value).toBe("$x^{2}$");
    expect(e.value.slice(e.selStart, e.selEnd)).toBe("x");
  });

  it("adds a bare script inside existing maths", () => {
    expect(applySymbol("$x$", 2, 2, "script", "^{2}").value).toBe("$x^{2}$");
  });

  it("wraps maths symbols in dollars once, never nesting them", () => {
    expect(at("Area ", "math", "\\pi").value).toBe("Area $\\pi$");
    expect(applySymbol("$2$", 2, 2, "math", "\\pi").value).toBe("$2\\pi$");
  });

  it("puts the caret inside a fraction's first brace", () => {
    const e = at("", "math", "\\frac{}{}", 6);
    expect(e.value).toBe("$\\frac{}{}$");
    expect(e.selStart).toBe(7);
  });

  it("leaves plain symbols as text", () => {
    expect(at("30", "plain", "°").value).toBe("30°");
  });

  it("regression: power then root no longer leaves stray syntax", () => {
    let v = "Solve for x";
    v = at(v, "script", "^{2}").value;
    v = at(v, "math", "\\sqrt{}", 6).value;
    // Joined into one span: `$…$$…$` would read as a display fence.
    expect(v).toBe("Solve for $x^{2}\\sqrt{}$");
    expect(v).not.toContain("$$");
    expect(insideMath(v, v.length)).toBe(false);
  });

  it("extends the previous span when a script follows it", () => {
    const e = at("$2x$", "script", "^{2}");
    expect(e.value).toBe("$2x^{2}$");
    expect(e.value.slice(e.selStart, e.selEnd)).toBe("2");
  });
});
