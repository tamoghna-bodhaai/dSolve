"use client";

import type { NumberLineSpec } from "@/lib/schemas";
import { Figure, STROKE, useWidth } from "./Figure";

type Spec = NumberLineSpec;

/** Solution sets for inequalities and domains. */
export function NumberLine({ spec }: { spec: Spec }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();

  const { min: lo, max: hi } = spec.range;
  const span = hi - lo || 1;
  const pad = 28;
  const axisY = 54;
  const height = axisY + 34 + spec.intervals.length * 22;
  const x = (v: number) => pad + ((Math.min(hi, Math.max(lo, v)) - lo) / span) * (width - pad * 2);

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
          <line
            x1={pad - 14}
            y1={axisY}
            x2={width - pad + 14}
            y2={axisY}
            stroke={STROKE.ink}
            strokeWidth={1.5}
          />
          {/* Open ends: the line continues past the window in both directions. */}
          {[
            [pad - 14, pad - 6],
            [width - pad + 14, width - pad + 6],
          ].map(([tip, tail], i) => (
            <polyline
              key={i}
              points={`${tail},${axisY - 4} ${tip},${axisY} ${tail},${axisY + 4}`}
              fill="none"
              stroke={STROKE.ink}
              strokeWidth={1.5}
            />
          ))}

          {spec.ticks.map((t, i) => (
            <g key={`${t.at}-${i}`}>
              <line x1={x(t.at)} y1={axisY - 5} x2={x(t.at)} y2={axisY + 5} stroke={STROKE.muted} strokeWidth={1.5} />
              <text
                x={x(t.at)}
                y={axisY + 21}
                textAnchor="middle"
                fontSize={12}
                fontFamily="var(--font-mono), monospace"
                fill={STROKE.muted}
              >
                {t.label || String(t.at)}
              </text>
            </g>
          ))}

          {spec.intervals.map((iv, i) => {
            const y = axisY - 20 - i * 22;
            const x1 = x(Math.min(iv.from, iv.to));
            const x2 = x(Math.max(iv.from, iv.to));
            return (
              <g key={i}>
                <line x1={x1} y1={y} x2={x2} y2={y} stroke={STROKE.mark} strokeWidth={4} strokeLinecap="butt" />
                {/* Filled endpoint = included, hollow = excluded. */}
                <circle
                  cx={x1}
                  cy={y}
                  r={5}
                  fill={iv.closedLeft ? STROKE.mark : STROKE.card}
                  stroke={STROKE.mark}
                  strokeWidth={2}
                />
                <circle
                  cx={x2}
                  cy={y}
                  r={5}
                  fill={iv.closedRight ? STROKE.mark : STROKE.card}
                  stroke={STROKE.mark}
                  strokeWidth={2}
                />
                {iv.label ? (
                  <text
                    x={(x1 + x2) / 2}
                    y={y - 10}
                    textAnchor="middle"
                    fontSize={12}
                    fontFamily="var(--font-mono), monospace"
                    fill={STROKE.mark}
                  >
                    {iv.label}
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
