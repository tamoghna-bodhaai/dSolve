import { runInNewContext } from "node:vm";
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

  it.each([
    { saved: null, theme: "light", themeChoice: "light" },
    { saved: "invalid", theme: "light", themeChoice: "light" },
    { saved: "dark", theme: "dark", themeChoice: "dark" },
    { saved: "system", theme: "dark", themeChoice: "system" },
  ])("applies $theme with saved choice $saved on a dark OS", ({ saved, theme, themeChoice }) => {
    const dataset = {};
    runInNewContext(THEME_BOOT_SCRIPT, {
      document: { documentElement: { dataset } },
      localStorage: { getItem: () => saved },
      matchMedia: () => ({ matches: true }),
    });
    expect(dataset).toEqual({ theme, themeChoice });
  });

  it("applies light when storage is blocked", () => {
    const dataset = {};
    runInNewContext(THEME_BOOT_SCRIPT, {
      document: { documentElement: { dataset } },
      localStorage: { getItem: () => { throw new Error("Storage blocked"); } },
    });
    expect(dataset).toEqual({ theme: "light", themeChoice: "light" });
  });

  it("closes over an IIFE so it leaks no globals", () => {
    expect(THEME_BOOT_SCRIPT.startsWith("(function(){")).toBe(true);
    expect(THEME_BOOT_SCRIPT.trimEnd().endsWith("})();")).toBe(true);
  });

  it("contains no script-closing sequence that would break out of the tag", () => {
    expect(THEME_BOOT_SCRIPT.toLowerCase()).not.toContain("</script");
  });
});
