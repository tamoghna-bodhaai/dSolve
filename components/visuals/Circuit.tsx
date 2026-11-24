"use client";

import type { ReactNode } from "react";
import type { CircuitSpec } from "@/lib/schemas";
import { ArrowDefs, Figure, STROKE, useWidth } from "./Figure";

type Spec = CircuitSpec;
type Kind = Spec["elements"][number]["kind"];

/** Half-width of each glyph in px; leads run from the terminals to this edge. */
const GLYPH_HALF: Record<Kind, number> = {
  battery: 12,
  resistor: 20,
  capacitor: 7,
  inductor: 20,
  switch: 16,
  ammeter: 13,
  voltmeter: 13,
  bulb: 13,
  wire: 0,
  ground: 0,
  junction: 0,
};

/** DC circuits on a logical grid. Each element spans two grid coordinates. */
export function Circuit({ spec }: { spec: Spec }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();

  const { cols, rows } = spec.grid;
  const pad = 34;
  // Square cells keep right angles looking right; derive from the tighter axis.
  const cell = Math.max(38, Math.min(86, (width - pad * 2) / Math.max(1, cols)));
  const svgW = Math.max(width, cell * cols + pad * 2);
  const svgH = cell * Math.max(1, rows) + pad * 2;
  const px = (v: number) => pad + v * cell;

  return (
    <Figure caption={spec.caption} scroll>
      <div ref={boxRef} className="w-full">
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          role="img"
          aria-label={spec.caption}
          className="block"
        >
          <ArrowDefs idPrefix="ckt" />

          {spec.elements.map((el, i) => {
            const x1 = px(el.from.x);
            const y1 = px(el.from.y);
            const x2 = px(el.to.x);
            const y2 = px(el.to.y);

            if (el.kind === "junction") {
              return <circle key={i} cx={x1} cy={y1} r={4} fill={STROKE.ink} />;
            }
            if (el.kind === "ground") {
              return <Ground key={i} x={x1} y={y1} label={el.label} />;
            }

            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const half = Math.min(GLYPH_HALF[el.kind], len / 2 - 2);

            // Leads: terminal → glyph edge, so the glyph never sits on a wire.
            const ux = dx / len;
            const uy = dy / len;

            return (
              <g key={i}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={mx - ux * half}
                  y2={my - uy * half}
                  stroke={STROKE.ink}
                  strokeWidth={1.75}
                  strokeLinecap="round"
                />
                <line
                  x1={mx + ux * half}
                  y1={my + uy * half}
                  x2={x2}
                  y2={y2}
                  stroke={STROKE.ink}
                  strokeWidth={1.75}
                  strokeLinecap="round"
                />
                {half > 0 ? (
                  <g transform={`translate(${mx} ${my}) rotate(${angle})`}>
                    {/* The glyph rotates with the component, but a meter's
                        letter must stay upright — a leftward branch would
                        otherwise print the A or V upside down. */}
                    <Glyph kind={el.kind} counterRotate={-angle} />
                  </g>
                ) : null}
                {el.label ? (
                  // Labels sit perpendicular to the component, upright.
                  <text
                    x={mx - uy * 20}
                    y={my + ux * 20}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={12}
                    fontFamily="var(--font-mono), monospace"
                    fill={STROKE.work}
                    paintOrder="stroke"
                    stroke="var(--card)"
                    strokeWidth={3.5}
                    strokeLinejoin="round"
                  >
                    {el.label}
                  </text>
                ) : null}
              </g>
            );
          })}

          {spec.currents.map((c, i) => {
            const cx = px(c.at.x);
            const cy = px(c.at.y);
            const r = (c.angleDeg * Math.PI) / 180;
            const ex = cx + Math.cos(r) * 22;
            const ey = cy - Math.sin(r) * 22;
            return (
              <g key={`i-${i}`}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={ex}
                  y2={ey}
                  stroke={STROKE.mark}
                  strokeWidth={2}
                  markerEnd="url(#ckt-arrow-mark)"
                />
                <text
                  x={ex + Math.cos(r) * 12}
                  y={ey - Math.sin(r) * 12}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={12}
                  fontFamily="var(--font-mono), monospace"
                  fill={STROKE.mark}
                >
                  {c.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </Figure>
  );
}

function Ground({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <g>
      <line x1={x} y1={y} x2={x} y2={y + 10} stroke={STROKE.ink} strokeWidth={1.75} />
      {[0, 1, 2].map((i) => (
        <line
          key={i}
          x1={x - 11 + i * 3.5}
          y1={y + 11 + i * 4}
          x2={x + 11 - i * 3.5}
          y2={y + 11 + i * 4}
          stroke={STROKE.ink}
          strokeWidth={1.75}
        />
      ))}
      {label ? (
        <text x={x + 18} y={y + 16} fontSize={12} fontFamily="var(--font-mono), monospace" fill={STROKE.muted}>
          {label}
        </text>
      ) : null}
    </g>
  );
}

/** Each glyph is drawn horizontally about the origin, then rotated into place. */
function Glyph({ kind, counterRotate = 0 }: { kind: Kind; counterRotate?: number }): ReactNode {
  const s = { stroke: STROKE.ink, strokeWidth: 1.75, fill: "none" } as const;

  switch (kind) {
    case "resistor":
      return (
        <polyline
          points="-20,0 -15,0 -12,-7 -6,7 0,-7 6,7 12,-7 15,0 20,0"
          {...s}
          strokeLinejoin="round"
        />
      );
    case "battery":
      return (
        <g {...s}>
          {/* Long plate = positive terminal. */}
          <line x1={-4} y1={-11} x2={-4} y2={11} />
          <line x1={4} y1={-5} x2={4} y2={5} />
          <line x1={-12} y1={0} x2={-4} y2={0} />
          <line x1={4} y1={0} x2={12} y2={0} />
        </g>
      );
    case "capacitor":
      return (
        <g {...s}>
          <line x1={-3} y1={-11} x2={-3} y2={11} />
          <line x1={3} y1={-11} x2={3} y2={11} />
        </g>
      );
    case "inductor":
      return (
        <path
          d="M -20 0 q 5 -11 10 0 q 5 -11 10 0 q 5 -11 10 0 q 5 -11 10 0"
          {...s}
          strokeLinecap="round"
        />
      );
    case "switch":
      return (
        <g {...s}>
          <circle cx={-14} cy={0} r={2.5} fill={STROKE.ink} />
          <circle cx={14} cy={0} r={2.5} fill={STROKE.ink} />
          <line x1={-14} y1={0} x2={10} y2={-12} strokeLinecap="round" />
        </g>
      );
    case "ammeter":
    case "voltmeter":
      return (
        <g>
          <circle cx={0} cy={0} r={12} stroke={STROKE.ink} strokeWidth={1.75} fill="var(--card)" />
          <text
            x={0}
            y={1}
            transform={`rotate(${counterRotate})`}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={12}
            fontFamily="var(--font-mono), monospace"
            fill={STROKE.ink}
          >
            {kind === "ammeter" ? "A" : "V"}
          </text>
        </g>
      );
    case "bulb":
      return (
        <g>
          <circle cx={0} cy={0} r={12} stroke={STROKE.ink} strokeWidth={1.75} fill="var(--card)" />
          <line x1={-8} y1={-8} x2={8} y2={8} stroke={STROKE.ink} strokeWidth={1.5} />
          <line x1={8} y1={-8} x2={-8} y2={8} stroke={STROKE.ink} strokeWidth={1.5} />
        </g>
      );
    default:
      return null;
  }
}
