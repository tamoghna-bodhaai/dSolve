import type { CSSProperties } from "react";

/**
 * Small blue-pen drawings for the landing page. Each stroke writes itself in
 * (`.pen`, staggered by --d), so remounting a sketch replays it.
 *
 * These are illustrations, not the app's diagram renderers: those size
 * themselves for a full solution column and are far too tall for a teaser.
 */

export type SketchKind = "parabola" | "incline" | "molecule" | "circuit" | "ray";

const d = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

export function Sketch({ kind, delay = 0, className = "" }: { kind: SketchKind; delay?: number; className?: string }) {
  const ink = { fill: "none", stroke: "var(--work)", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const faint = { ...ink, stroke: "var(--rule-strong)", strokeWidth: 1 } as const;
  const label = "fill-ink-2 font-mono text-[7px]";

  return (
    <svg viewBox="0 0 160 100" className={`block h-auto w-full ${className}`} role="img" aria-label={LABELS[kind]}>
      <defs>
        <marker id={`tip-${kind}`} viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L6 3 L0 6 Z" fill="var(--work)" />
        </marker>
      </defs>

      {kind === "parabola" ? (
        <>
          <path d="M12 60 H150" pathLength={1} className="pen" style={d(delay)} {...faint} />
          <path d="M5 6 V94" pathLength={1} className="pen" style={d(delay)} {...faint} />
          <path d="M20 15 Q80 111 140 15" pathLength={1} className="pen" style={{ ...d(delay + 0.3), "--pen-dur": "1.2s" } as CSSProperties} {...ink} />
          <circle cx="65" cy="60" r="2.6" fill="var(--work)" className="rise-d" style={d(delay + 1.3)} />
          <circle cx="95" cy="60" r="2.6" fill="var(--work)" className="rise-d" style={d(delay + 1.4)} />
          <text x="58" y="72" className={label}>2</text>
          <text x="97" y="72" className={label}>3</text>
        </>
      ) : null}

      {kind === "incline" ? (
        <>
          <path d="M20 85 L140 85 L140 16 Z" pathLength={1} className="pen" style={d(delay)} {...faint} />
          <path d="M68 35.5 h24 v15 h-24 Z" transform="rotate(-30 80 50.5)" pathLength={1} className="pen" style={d(delay + 0.5)} {...ink} />
          <path d="M76 44 V80" pathLength={1} className="pen" markerEnd={`url(#tip-${kind})`} style={d(delay + 1)} {...ink} />
          <path d="M76 44 L62 20" pathLength={1} className="pen" markerEnd={`url(#tip-${kind})`} style={d(delay + 1.2)} {...ink} />
          <path d="M76 44 L98 31" pathLength={1} className="pen" markerEnd={`url(#tip-${kind})`} style={d(delay + 1.4)} {...ink} />
          <text x="80" y="82" className={label}>mg</text>
          <text x="54" y="20" className={label}>N</text>
          <text x="100" y="30" className={label}>f</text>
          <text x="34" y="82" className={label}>30°</text>
        </>
      ) : null}

      {kind === "molecule" ? (
        <>
          <path d="M51 46 H69 M51 54 H69 M91 46 H109 M91 54 H109" pathLength={1} className="pen" style={d(delay + 0.6)} {...ink} />
          {[40, 80, 120].map((cx, i) => (
            <circle key={cx} cx={cx} cy="50" r="11" pathLength={1} className="pen" style={d(delay + i * 0.2)} {...ink} />
          ))}
          <text x="37" y="53" className="fill-ink font-mono text-[9px]">O</text>
          <text x="77" y="53" className="fill-ink font-mono text-[9px]">C</text>
          <text x="117" y="53" className="fill-ink font-mono text-[9px]">O</text>
          <text x="60" y="82" className={label}>linear, 180°</text>
        </>
      ) : null}

      {kind === "circuit" ? (
        <>
          <path
            d="M30 25 H70 l4 -6 l8 12 l8 -12 l8 12 l8 -12 l4 6 H130 V75 H86 M74 75 H30 V25"
            pathLength={1}
            className="pen"
            style={{ ...d(delay), "--pen-dur": "1.4s" } as CSSProperties}
            {...ink}
          />
          <path d="M74 66 V84 M86 70 V80" pathLength={1} className="pen" style={d(delay + 1.2)} {...ink} strokeWidth={2.2} />
          <text x="82" y="14" className={label}>4 Ω</text>
          <text x="72" y="95" className={label}>12 V</text>
          <path d="M44 25 l6 0" markerEnd={`url(#tip-${kind})`} className="rise-d" style={d(delay + 1.5)} {...ink} />
          <text x="42" y="20" className={label}>I</text>
        </>
      ) : null}

      {kind === "ray" ? (
        <>
          <path d="M10 50 H150" pathLength={1} className="pen" style={d(delay)} {...faint} />
          <path d="M80 15 Q92 50 80 85 Q68 50 80 15 Z" pathLength={1} className="pen" style={d(delay + 0.2)} {...ink} />
          <path d="M35 50 V28" pathLength={1} className="pen" markerEnd={`url(#tip-${kind})`} style={d(delay + 0.5)} {...ink} />
          <path d="M35 28 H80 L140 86.7" pathLength={1} className="pen" style={d(delay + 0.8)} {...ink} />
          <path d="M35 28 L140 79.3" pathLength={1} className="pen" style={d(delay + 1)} {...ink} />
          <path d="M125 50 V72" pathLength={1} className="pen" markerEnd={`url(#tip-${kind})`} style={{ ...d(delay + 1.5), stroke: "var(--mark)" }} {...{ ...ink, stroke: "var(--mark)" }} />
          <text x="112" y="44" className={label}>image</text>
        </>
      ) : null}
    </svg>
  );
}

const LABELS: Record<SketchKind, string> = {
  parabola: "Graph of y = (x − 2)(x − 3) crossing the x-axis at 2 and 3",
  incline: "Free-body diagram of a block on a 30° incline",
  molecule: "Carbon dioxide, O=C=O, a linear molecule",
  circuit: "A cell driving current through a resistor",
  ray: "Ray diagram of a convex lens forming an inverted image",
};
