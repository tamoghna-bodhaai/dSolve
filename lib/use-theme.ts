"use client";

import { useEffect, useState } from "react";
import {
  applyTheme,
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
 * writes a concrete `data-theme`, which then outranks the `prefers-color-scheme`
 * block in CSS, so flipping the OS theme with the tab already open changes
 * nothing. Called from `useThemeChoice` so it is mounted on every page via the
 * header, not only where a themed diagram happens to be.
 */
function useSystemSync() {
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (readChoice() === "system") applyTheme("system");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
}

/** The stored choice, kept in sync across tabs and with the OS. */
export function useThemeChoice() {
  const [choice, setLocal] = useState<ThemeChoice>("system");
  useSystemSync();

  useEffect(() => {
    // Read after hydration: the server has no way to know the choice, so the
    // first paint is whatever the pre-paint script in `layout.tsx` applied.
    // Deferred off a microtask so the extra render does not cascade
    // synchronously out of the effect body.
    void Promise.resolve().then(() => setLocal(readChoice()));

    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY || e.key === null) {
        const next = readChoice();
        setLocal(next);
        applyTheme(next);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return [choice, (next: ThemeChoice) => { setLocal(next); setChoice(next); }] as const;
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
