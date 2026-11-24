"use client";

import type { EnergyLevelSpec } from "@/lib/schemas";
import { ArrowDefs, Figure, STROKE, useWidth } from "./Figure";

type Spec = EnergyLevelSpec;

/** Atomic transitions and orbital/MO diagrams. */
export function EnergyLevel({ spec }: { spec: Spec }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const height = Math.round(Math.min(420, Math.max(240, spec.levels.length * 46 + 70)));

  const padT = 26;
  const padB = 30;
  const leftGutter = 54;
  const lineL = leftGutter + 10;
  const lineR = Math.max(lineL + 60, width - 76);

  const energies = spec.levels.map((l) => l.energy);
  const lo = Math.min(...energies, 0);
  const hi = Math.max(...energies, lo + 1);
  const spanE = hi - lo || 1;
  // Energy grows upward, so invert.
  const y = (e: number) => padT + (1 - (e - lo) / spanE) * (height - padT - padB);

  return (
    <Figure caption={spec.caption}>
      <div ref={boxRef} className="w-full">
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={spec.caption}
          className="block max-w-full"
        >
          <ArrowDefs idPrefix="lvl" />

          {/* Energy axis */}
          <line
            x1={leftGutter}
            y1={height - padB}
            x2={leftGutter}
            y2={padT - 8}
            stroke={STROKE.rule}
            strokeWidth={1.5}
            markerEnd="url(#lvl-arrow-muted)"
          />
          <text
            x={leftGutter - 8}
            y={padT - 10}
            textAnchor="end"
            fontSize={11}
            fontFamily="var(--font-mono), monospace"
            fill={STROKE.muted}
          >
            {spec.unit ? `E / ${spec.unit}` : "E"}
          </text>

          {spec.levels.map((lv, i) => {
            const ly = y(lv.energy);
            return (
              <g key={i}>
                <line x1={lineL} y1={ly} x2={lineR} y2={ly} stroke={STROKE.ink} strokeWidth={2} />
                <text
                  x={lineR + 8}
                  y={ly}
                  dominantBaseline="middle"
                  fontSize={12}
                  fontFamily="var(--font-mono), monospace"
                  fill={STROKE.ink}
                >
                  {lv.label}
                </text>
                {/* Electron occupancy as paired spin arrows. */}
                {Array.from({ length: Math.min(2, Math.max(0, Math.round(lv.occupancy))) }, (_, k) => (
                  <text
                    key={k}
                    x={lineL + 14 + k * 13}
                    y={ly - 1}
                    dominantBaseline="middle"
                    textAnchor="middle"
                    fontSize={15}
                    fill={STROKE.work}
                  >
                    {k === 0 ? "↑" : "↓"}
                  </text>
                ))}
              </g>
            );
          })}

          {spec.transitions.map((t, i) => {
            const from = spec.levels[t.fromIndex];
            const to = spec.levels[t.toIndex];
            if (!from || !to) return null;
            const tx = lineL + 40 + ((i * 34) % Math.max(40, lineR - lineL - 80));
            return (
              <g key={`t-${i}`}>
                <line
                  x1={tx}
                  y1={y(from.energy)}
                  x2={tx}
                  y2={y(to.energy)}
                  stroke={STROKE.mark}
                  strokeWidth={1.75}
                  markerEnd="url(#lvl-arrow-mark)"
                />
                {t.label ? (
                  <text
                    x={tx + 5}
                    y={(y(from.energy) + y(to.energy)) / 2}
                    dominantBaseline="middle"
                    fontSize={11}
                    fontFamily="var(--font-mono), monospace"
                    fill={STROKE.mark}
                    paintOrder="stroke"
                    stroke="var(--card)"
                    strokeWidth={3}
                    strokeLinejoin="round"
                  >
                    {t.label}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>
    </Figure>
  );
}
