import { describe, expect, it } from "vitest";
import {
  isThemeChoice,
  nextChoice,
  resolve,
  THEME_BOOT_SCRIPT,
  THEME_KEY,
  type ThemeChoice,
} from "../theme";

describe("nextChoice", () => {
  it("cycles system → light → dark → system", () => {
    expect(nextChoice("system")).toBe("light");
    expect(nextChoice("light")).toBe("dark");
    expect(nextChoice("dark")).toBe("system");
  });

  it("returns to the start after three presses", () => {
    const start: ThemeChoice = "system";
    expect(nextChoice(nextChoice(nextChoice(start)))).toBe(start);
  });
});

describe("isThemeChoice", () => {
  it("accepts the three choices and nothing else", () => {
    expect(["system", "light", "dark"].every(isThemeChoice)).toBe(true);
    for (const bad of ["Dark", "", "auto", null, undefined, 1, {}]) {
      expect(isThemeChoice(bad)).toBe(false);
    }
  });
});

describe("resolve", () => {
  it("passes an explicit choice straight through", () => {
    expect(resolve("light")).toBe("light");
    expect(resolve("dark")).toBe("dark");
  });

  it("falls back to light when matchMedia is unavailable", () => {
    // Node has no matchMedia, which is also the pre-hydration server case.
    expect(resolve("system")).toBe("light");
  });
});

describe("THEME_BOOT_SCRIPT", () => {
  it("reads the same storage key the hooks write", () => {
    expect(THEME_BOOT_SCRIPT).toContain(JSON.stringify(THEME_KEY));
  });

  it("is wrapped in try/catch, since blocked storage throws on read", () => {
    expect(THEME_BOOT_SCRIPT).toContain("try{");
    expect(THEME_BOOT_SCRIPT).toContain("catch");
  });

  it("writes a resolved value, never the literal 'system'", () => {
    // CSS only has a [data-theme="dark"] block; "system" there would be inert.
    expect(THEME_BOOT_SCRIPT).toContain('d.dataset.theme=r');
    expect(THEME_BOOT_SCRIPT).toMatch(/c==="system"\?\(matchMedia/);
  });

  it("closes over an IIFE so it leaks no globals", () => {
    expect(THEME_BOOT_SCRIPT.startsWith("(function(){")).toBe(true);
    expect(THEME_BOOT_SCRIPT.trimEnd().endsWith("})();")).toBe(true);
  });

  it("contains no script-closing sequence that would break out of the tag", () => {
    expect(THEME_BOOT_SCRIPT.toLowerCase()).not.toContain("</script");
  });
});
