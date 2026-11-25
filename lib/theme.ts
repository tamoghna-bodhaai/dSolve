/**
 * Theme choice and resolution.
 *
 * This half is environment-free on purpose — no React import, no `"use client"`.
 * The root layout is a server component and needs the real
 * `THEME_BOOT_SCRIPT` string, and a module that so much as imports `useState`
 * cannot be pulled into a server component at all. The hooks therefore live
 * next door in `use-theme.ts`.
 *
 * Three choices, two outcomes: "system" is not a palette, it is a deferral to
 * the OS. Everything downstream — CSS, Mermaid, smiles-drawer — wants the
 * *resolved* value, so that distinction is collapsed exactly once, here.
 */

export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_KEY = "dsolve.theme";
export const DEFAULT_THEME_CHOICE = "light";
const CHOICES: ThemeChoice[] = ["system", "light", "dark"];

export function isThemeChoice(v: unknown): v is ThemeChoice {
  return typeof v === "string" && (CHOICES as string[]).includes(v);
}

/** The order the toggle cycles in: system → light → dark → system. */
export function nextChoice(current: ThemeChoice): ThemeChoice {
  return CHOICES[(CHOICES.indexOf(current) + 1) % CHOICES.length];
}

export function systemTheme(): ResolvedTheme {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function resolve(choice: ThemeChoice): ResolvedTheme {
  return choice === "system" ? systemTheme() : choice;
}

export function readChoice(): ThemeChoice {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    return isThemeChoice(raw) ? raw : DEFAULT_THEME_CHOICE;
  } catch {
    // Private mode or blocked storage: no stored preference to honour.
    return DEFAULT_THEME_CHOICE;
  }
}

/**
 * Writes the resolved theme to the document and tells the rest of the app.
 *
 * `data-theme` always carries a concrete "light"/"dark" — never "system" — so
 * CSS needs one override block rather than a media query per choice. The
 * original choice rides along in `data-theme-choice` for the toggle to read.
 */
export function applyTheme(choice: ThemeChoice) {
  const root = document.documentElement;
  const resolved = resolve(choice);
  root.dataset.theme = resolved;
  root.dataset.themeChoice = choice;
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: resolved }));
}

export function setChoice(choice: ThemeChoice) {
  try {
    localStorage.setItem(THEME_KEY, choice);
  } catch {
    // The theme still applies for this session; it just will not persist.
  }
  applyTheme(choice);
}

export const THEME_EVENT = "dsolve:theme";

/**
 * Runs before first paint, inlined into the document head.
 *
 * Kept as a string on purpose: a stored dark preference must be on the
 * document element before the browser paints, and anything that waits for
 * React to hydrate is a visible white flash on every page load.
 */
export const THEME_BOOT_SCRIPT = `(function(){
var c=${JSON.stringify(DEFAULT_THEME_CHOICE)};
try{
var saved=localStorage.getItem(${JSON.stringify(THEME_KEY)});
if(saved==="light"||saved==="dark"||saved==="system")c=saved;
}catch(e){}
var r=c==="system"?(typeof matchMedia==="function"&&matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):c;
var d=document.documentElement;d.dataset.theme=r;d.dataset.themeChoice=c;
})();`;

/**
 * Resolves a CSS custom property to its current concrete value.
 *
 * For renderers that cannot take `var(--work)` as a colour because they bake
 * the palette into generated markup — Mermaid, chiefly. Reading it back from
 * the document keeps `globals.css` the single source of truth instead of
 * duplicating the palette in TypeScript, which is how the two drift apart.
 */
export function cssColor(name: string, fallback: string): string {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}
