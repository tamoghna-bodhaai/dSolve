"use client";

import { useEffect, useState } from "react";
import {
  applyTheme,
  DEFAULT_THEME_CHOICE,
  isThemeChoice,
  readChoice,
  type ResolvedTheme,
  setChoice,
  THEME_EVENT,
  THEME_KEY,
  type ThemeChoice,
} from "./theme";

/**
 * The React half of theming, split from `theme.ts` because that module is
 * imported by the root layout — a server component, which cannot import
 * anything that reaches for `useState`.
 */

/**
 * Watches the OS setting and re-resolves while the choice is "system".
 *
 * Without this the "system" choice is frozen at page load: the boot script
 * writes a concrete `data-theme` at page load. Called from `useThemeChoice`
 * so the app header also keeps the resolved theme in sync with OS changes.
 */
function useSystemSync() {
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (document.documentElement.dataset.themeChoice === "system") applyTheme("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
}

/** The stored choice, kept in sync between controls and across tabs. */
export function useThemeChoice() {
  const [choice, setLocal] = useState<ThemeChoice>(DEFAULT_THEME_CHOICE);
  useSystemSync();

  useEffect(() => {
    // Read after hydration: the server has no way to know the choice, so the
    // first paint is whatever the pre-paint script in `layout.tsx` applied.
    // Deferred off a microtask so the extra render does not cascade
    // synchronously out of the effect body.
    const onTheme = () => {
      const current = document.documentElement.dataset.themeChoice;
      setLocal(isThemeChoice(current) ? current : readChoice());
    };
    void Promise.resolve().then(onTheme);

    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY || e.key === null) applyTheme(readChoice());
    };
    window.addEventListener(THEME_EVENT, onTheme);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, onTheme);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return [choice, setChoice] as const;
}

/**
 * The resolved theme, for renderers that bake colours into their output.
 *
 * Most of the UI needs nothing of the sort — it reads CSS custom properties,
 * which reflow on their own. This is for Mermaid and smiles-drawer, which take
 * a palette at render time and so must be re-run when the theme flips.
 */
export function useResolvedTheme(): ResolvedTheme {
  const [theme, setTheme] = useState<ResolvedTheme>("light");

  useEffect(() => {
    const read = (): ResolvedTheme =>
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";

    void Promise.resolve().then(() => setTheme(read()));

    // `applyTheme` is the only thing that writes `data-theme`, and it always
    // announces itself — including when `useSystemSync` re-resolves after an
    // OS change. So following that one event is sufficient here.
    const onTheme = () => setTheme(read());
    window.addEventListener(THEME_EVENT, onTheme);
    return () => window.removeEventListener(THEME_EVENT, onTheme);
  }, []);

  return theme;
}
