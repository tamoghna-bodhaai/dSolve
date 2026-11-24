"use client";

import { nextChoice, type ThemeChoice } from "@/lib/theme";
import { useThemeChoice } from "@/lib/use-theme";

const DESCRIPTION: Record<ThemeChoice, string> = {
  system: "matching your device",
  light: "light",
  dark: "dark",
};

/**
 * Light, dark, or follow the device — one button, cycling in that order.
 *
 * A cycling control rather than three radios because the header has to hold a
 * question's worth of other affordances on a 375px screen, and because the
 * glyph states what is active without needing a label beside it.
 */
export function ThemeToggle() {
  const [choice, setChoice] = useThemeChoice();
  const next = nextChoice(choice);

  return (
    <button
      type="button"
      onClick={() => setChoice(next)}
      // The accessible name carries both the state and the outcome; a lone
      // "Toggle theme" leaves a screen reader user unable to tell which of the
      // three it is currently on.
      aria-label={`Theme: ${DESCRIPTION[choice]}. Switch to ${DESCRIPTION[next]}.`}
      title={`Theme: ${DESCRIPTION[choice]} — switch to ${DESCRIPTION[next]}`}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-rule text-ink-2 transition-colors hover:border-work hover:text-work"
    >
      <Glyph choice={choice} />
    </button>
  );
}

function Glyph({ choice }: { choice: ThemeChoice }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (choice === "light") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4.2" />
        {/* Eight rays, placed by rotation rather than written out by hand. */}
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          const [sx, sy] = [12 + Math.cos(a) * 7.2, 12 + Math.sin(a) * 7.2];
          const [ex, ey] = [12 + Math.cos(a) * 9.6, 12 + Math.sin(a) * 9.6];
          return <line key={i} x1={sx} y1={sy} x2={ex} y2={ey} />;
        })}
      </svg>
    );
  }

  if (choice === "dark") {
    return (
      <svg {...common}>
        <path d="M20 14.2A8.4 8.4 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z" />
      </svg>
    );
  }

  // System: a disc lit on one side, the two palettes meeting in one mark.
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 3.6a8.4 8.4 0 0 0 0 16.8z" fill="currentColor" stroke="none" />
    </svg>
  );
}
