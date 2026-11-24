"use client";

import type { RaySpec } from "@/lib/schemas";
import { ArrowDefs, Figure, STROKE, useWidth } from "./Figure";

type Spec = RaySpec;

/** Lens and mirror ray diagrams. */
export function RayDiagram({ spec }: { spec: Spec }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const height = Math.round(Math.min(320, Math.max(220, width * 0.5)));

  const axisY = height / 2;
  const pad = 30;
  const usable = width - pad * 2;

  // Fit to what is actually in the diagram rather than trusting `axisLength`.
  // A converging lens puts the image far beyond the object, and a model that
  // reports axisLength as the object distance would push the image clean off
  // the canvas. Measuring the real extent makes the figure correct whatever
  // the model reports.
  const xs: number[] = [0];
  for (const el of spec.elements) {
    xs.push(el.x, el.x + Math.abs(el.focalLength), el.x - Math.abs(el.focalLength));
  }
  if (spec.object) xs.push(spec.object.x);
  if (spec.image) xs.push(spec.image.x);

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const spanX = Math.max(maxX - minX, 1) * 1.12;
  const midX = (minX + maxX) / 2;

  const heights = [spec.object?.height ?? 0, spec.image?.height ?? 0].map(Math.abs);
  const spanY = Math.max(...heights, spanX * 0.12) * 2.6;

  const sx = (v: number) => pad + usable / 2 + ((v - midX) / spanX) * usable;
  const sy = (h: number) => axisY - (h / spanY) * (height - 50);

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
          <ArrowDefs idPrefix="ray" />

          {/* Principal axis */}
          <line
            x1={pad}
            y1={axisY}
            x2={width - pad}
            y2={axisY}
            stroke={STROKE.rule}
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />

          {spec.elements.map((el, i) => {
            const x = sx(el.x);
            const h = Math.min(height * 0.32, Math.max(30, Math.abs(sy(Math.max(...heights, 1)) - axisY) * 1.25));
            const concaveMirror = el.kind === "concave-mirror";
            const convexMirror = el.kind === "convex-mirror";

            return (
              <g key={i}>
                {el.kind === "convex-lens" ? (
                  <path
                    d={`M ${x} ${axisY - h} Q ${x + h * 0.3} ${axisY} ${x} ${axisY + h} Q ${x - h * 0.3} ${axisY} ${x} ${axisY - h} Z`}
                    fill="var(--work-soft)"
                    stroke={STROKE.work}
                    strokeWidth={1.75}
                  />
                ) : el.kind === "concave-lens" ? (
                  <path
                    d={`M ${x - 8} ${axisY - h} Q ${x + 2} ${axisY} ${x - 8} ${axisY + h} L ${x + 8} ${axisY + h} Q ${x - 2} ${axisY} ${x + 8} ${axisY - h} Z`}
                    fill="var(--work-soft)"
                    stroke={STROKE.work}
                    strokeWidth={1.75}
                  />
                ) : concaveMirror || convexMirror ? (
                  <path
                    d={`M ${x} ${axisY - h} Q ${x + (concaveMirror ? -16 : 16)} ${axisY} ${x} ${axisY + h}`}
                    fill="none"
                    stroke={STROKE.work}
                    strokeWidth={2.5}
                  />
                ) : (
                  <line
                    x1={x}
                    y1={axisY - h}
                    x2={x}
                    y2={axisY + h}
                    stroke={STROKE.work}
                    strokeWidth={2.5}
                  />
                )}

                {/* Focal points and centre of curvature, the construction marks
                    a student is actually looking for. */}
                {el.focalLength ? (
                  [-1, 1].map((sign) => {
                    const fx = sx(el.x + sign * Math.abs(el.focalLength));
                    return (
                      <g key={sign}>
                        <circle cx={fx} cy={axisY} r={2.5} fill={STROKE.muted} />
                        <text
                          x={fx}
                          y={axisY + 16}
                          textAnchor="middle"
                          fontSize={11}
                          fontFamily="var(--font-mono), monospace"
                          fill={STROKE.muted}
                        >
                          {sign < 0 ? "F" : "F′"}
                        </text>
                      </g>
                    );
                  })
                ) : null}

                {el.label ? (
                  <text
                    x={x}
                    y={axisY - h - 8}
                    textAnchor="middle"
                    fontSize={12}
                    fontFamily="var(--font-mono), monospace"
                    fill={STROKE.work}
                  >
                    {el.label}
                  </text>
                ) : null}
              </g>
            );
          })}

          {spec.object ? (
            <Upright
              x={sx(spec.object.x)}
              baseY={axisY}
              tipY={sy(spec.object.height)}
              label={spec.object.label}
              colour={STROKE.ink}
              marker="ray-arrow-ink"
            />
          ) : null}

          {spec.image ? (
            <Upright
              x={sx(spec.image.x)}
              baseY={axisY}
              tipY={sy(spec.image.height)}
              label={spec.image.label}
              colour={STROKE.mark}
              marker="ray-arrow-mark"
              dashed={spec.image.virtual}
            />
          ) : null}

          {/* Principal rays: parallel-then-through-focus, and through-centre. */}
          {spec.object && spec.elements[0] ? (
            (() => {
              const el = spec.elements[0];
              const ox = sx(spec.object.x);
              const oy = sy(spec.object.height);
              const ex = sx(el.x);
              // Terminate the construction at the image when we have one; only
              // run to the canvas edge when there is nothing to converge on.
              const far = spec.image ? sx(spec.image.x) : width - pad;
              const fy = spec.image ? sy(spec.image.height) : axisY;
              return (
                <g
                  stroke={STROKE.work}
                  strokeWidth={1.5}
                  fill="none"
                  strokeDasharray={spec.image?.virtual ? "5 4" : undefined}
                >
                  {/* Parallel to the axis, then refracted through the focus. */}
                  <polyline points={`${ox},${oy} ${ex},${oy} ${far},${fy}`} />
                  {/* Straight through the optical centre. */}
                  <polyline points={`${ox},${oy} ${ex},${axisY} ${far},${fy}`} />
                </g>
              );
            })()
          ) : null}
        </svg>
      </div>
    </Figure>
  );
}

function Upright({
  x,
  baseY,
  tipY,
  label,
  colour,
  marker,
  dashed = false,
}: {
  x: number;
  baseY: number;
  tipY: number;
  label: string;
  colour: string;
  marker: string;
  dashed?: boolean;
}) {
  return (
    <g>
      <line
        x1={x}
        y1={baseY}
        x2={x}
        y2={tipY}
        stroke={colour}
        strokeWidth={2.5}
        strokeDasharray={dashed ? "5 4" : undefined}
        markerEnd={`url(#${marker})`}
      />
      {label ? (
        <text
          x={x}
          y={tipY + (tipY < baseY ? -10 : 16)}
          textAnchor="middle"
          fontSize={12}
          fontFamily="var(--font-mono), monospace"
          fill={colour}
        >
          {label}
        </text>
      ) : null}
    </g>
  );
}
