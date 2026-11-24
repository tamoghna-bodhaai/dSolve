"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

/** Frame and caption shared by every visual, so they read as one family. */
export function Figure({
  caption,
  children,
  scroll = false,
}: {
  caption: string;
  children: ReactNode;
  scroll?: boolean;
}) {
  return (
    <figure className="my-4 overflow-hidden rounded-lg border border-rule bg-card">
      <div className={scroll ? "scroll-x" : ""}>{children}</div>
      {caption ? (
        <figcaption className="border-t border-rule px-3 py-2 font-sans text-xs leading-snug text-ink-2">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

/**
 * Container width, for SVG that must fit a phone and a desktop column alike.
 * Diagrams size to measurement rather than fixed pixels — a hard-coded 600px
 * viewport is the usual reason a diagram overflows on a 375px screen.
 */
export function useWidth<T extends HTMLElement>(fallback = 560) {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => setWidth(Math.max(240, el.clientWidth));
    update();

    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return [ref, width] as const;
}

/** Palette for diagram strokes, read from CSS so both themes stay correct. */
export const STROKE = {
  ink: "var(--ink)",
  muted: "var(--ink-2)",
  rule: "var(--rule-strong)",
  work: "var(--work)",
  mark: "var(--mark)",
  card: "var(--card)",
} as const;

/** Arrowheads, in both diagram colours. Include once per SVG that needs them. */
export function ArrowDefs({ idPrefix }: { idPrefix: string }) {
  return (
    <defs>
      {(["work", "mark", "ink", "muted"] as const).map((key) => (
        <marker
          key={key}
          id={`${idPrefix}-arrow-${key}`}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill={STROKE[key]} />
        </marker>
      ))}
    </defs>
  );
}
