"use client";

import type { VectorsSpec } from "@/lib/schemas";
import { ArrowDefs, Figure, STROKE, useWidth } from "./Figure";

type Spec = VectorsSpec;

const COLOUR: Record<Spec["vectors"][number]["kind"], keyof typeof STROKE> = {
  force: "work",
  velocity: "mark",
  acceleration: "mark",
  component: "muted",
  resultant: "ink",
};

/** Free-body and vector-addition diagrams. Hand-drawn SVG — no library. */
export function VectorDiagram({ spec }: { spec: Spec }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const height = Math.round(Math.min(420, Math.max(260, width * 0.72)));
  const cx = width / 2;
  const cy = height / 2;
  // Leave room for the longest label outside the longest arrow.
  const unit = Math.min(width, height) * 0.34;
  const id = "vec";

  /** Physics angles are CCW with y up; SVG's y grows downward. */
  const vec = (angleDeg: number, length: number) => {
    const r = (angleDeg * Math.PI) / 180;
    return { dx: Math.cos(r) * length, dy: -Math.sin(r) * length };
  };

  const maxMag = Math.max(0.0001, ...spec.vectors.map((v) => Math.abs(v.magnitude) || 1));

  const arrows = spec.vectors.map((v) => vec(v.angleDeg, ((Math.abs(v.magnitude) || 1) / maxMag) * unit));
  const obstacles = spec.shape === "incline" ? inclineObstacles(spec.inclineAngle ?? 30, cx, cy, unit) : [];
  const labels = spec.mode === "freebody" ? placeLabels(spec.vectors, arrows, cx, cy, width, height, obstacles) : [];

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
          <ArrowDefs idPrefix={id} />

          <Body shape={spec.shape} inclineAngle={spec.inclineAngle} cx={cx} cy={cy} unit={unit} />

          {spec.mode === "freebody"
            ? spec.vectors.map((v, i) => {
                const { dx, dy } = arrows[i];
                const colour = COLOUR[v.kind];
                const at = labels[i];
                return (
                  <g key={`${v.label}-${i}`}>
                    <line
                      x1={cx}
                      y1={cy}
                      x2={cx + dx}
                      y2={cy + dy}
                      stroke={STROKE[colour]}
                      strokeWidth={2}
                      strokeDasharray={v.kind === "component" ? "4 3" : undefined}
                      markerEnd={`url(#${id}-arrow-${colour})`}
                    />
                    <Label x={at.x} y={at.y} anchor={at.anchor} text={v.label} colour={STROKE[colour]} />
                  </g>
                );
              })
            : (() => {
                // Tip-to-tail, starting low-left so the chain has room to climb.
                let x = width * 0.2;
                let y = height * 0.78;
                const startX = x;
                const startY = y;
                const nodes = spec.vectors.map((v, i) => {
                  const len = ((Math.abs(v.magnitude) || 1) / maxMag) * unit;
                  const { dx, dy } = vec(v.angleDeg, len);
                  const seg = { x1: x, y1: y, x2: x + dx, y2: y + dy, v, i };
                  x += dx;
                  y += dy;
                  return seg;
                });
                return (
                  <>
                    {nodes.map(({ x1, y1, x2, y2, v, i }) => {
                      const colour = COLOUR[v.kind];
                      return (
                        <g key={`${v.label}-${i}`}>
                          <line
                            x1={x1}
                            y1={y1}
                            x2={x2}
                            y2={y2}
                            stroke={STROKE[colour]}
                            strokeWidth={2}
                            strokeDasharray={v.kind === "component" ? "4 3" : undefined}
                            markerEnd={`url(#${id}-arrow-${colour})`}
                          />
                          <Label
                            x={(x1 + x2) / 2 + 10}
                            y={(y1 + y2) / 2 - 6}
                            text={v.label}
                            colour={STROKE[colour]}
                          />
                        </g>
                      );
                    })}
                    {/* The resultant is the point of an addition diagram. */}
                    {nodes.length > 1 ? (
                      <line
                        x1={startX}
                        y1={startY}
                        x2={x}
                        y2={y}
                        stroke={STROKE.ink}
                        strokeWidth={2.5}
                        strokeDasharray="6 3"
                        markerEnd={`url(#${id}-arrow-ink)`}
                      />
                    ) : null}
                  </>
                );
              })()}
        </svg>
      </div>
    </Figure>
  );
}

/* ------------------------------------------------------------ label layout */

const LABEL_SIZE = 13;
/** Mono glyphs are ~0.6em wide; close enough to keep labels from colliding. */
const labelWidth = (text: string) => text.length * LABEL_SIZE * 0.62;

type Anchor = "start" | "middle" | "end";
interface Placed {
  x: number;
  y: number;
  anchor: Anchor;
}

/**
 * Where each free-body label goes. Every label sits just past its arrow's
 * tip and grows *away* from the arrow (left-anchored on a rightward arrow,
 * right-anchored on a leftward one), so a long label such as "mg sin 30°"
 * never spreads back over the body or the slope. A label that would overlap
 * one already placed is pushed further out along its own arrow.
 */
function placeLabels(
  vectors: Spec["vectors"],
  arrows: { dx: number; dy: number }[],
  cx: number,
  cy: number,
  width: number,
  height: number,
  obstacles: Box[] = [],
): Placed[] {
  const boxes: Box[] = [...obstacles];
  const pad = 3;
  return vectors.map((v, i) => {
    const { dx, dy } = arrows[i];
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;
    const anchor: Anchor = ux > 0.3 ? "start" : ux < -0.3 ? "end" : "middle";
    const w = labelWidth(v.label);
    const h = LABEL_SIZE + 2;

    let placed: Placed = { x: cx + dx, y: cy + dy, anchor };
    for (let step = 0; step < 6; step++) {
      const gap = 10 + step * 10;
      const x = cx + dx + ux * gap;
      const y = cy + dy + uy * gap;
      const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
      const box = { x0: x0 - pad, y0: y - h / 2 - pad, x1: x0 + w + pad, y1: y + h / 2 + pad };
      placed = { x, y, anchor };
      const clear = !boxes.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0);
      if (clear || step === 5) {
        boxes.push(box);
        break;
      }
    }
    // Keep it on the canvas.
    const w0 = placed.anchor === "start" ? 0 : placed.anchor === "end" ? w : w / 2;
    placed.x = Math.min(width - (w - w0) - 2, Math.max(w0 + 2, placed.x));
    placed.y = Math.min(height - h / 2, Math.max(h / 2, placed.y));
    return placed;
  });
}

function Label({
  x,
  y,
  text,
  colour,
  anchor = "middle",
}: {
  x: number;
  y: number;
  text: string;
  colour: string;
  anchor?: Anchor;
}) {
  if (!text) return null;
  return (
    <text
      x={x}
      y={y}
      fill={colour}
      fontSize={LABEL_SIZE}
      fontFamily="var(--font-mono), monospace"
      textAnchor={anchor}
      dominantBaseline="middle"
      // A halo keeps labels readable where they cross the body or another arrow.
      paintOrder="stroke"
      stroke="var(--card)"
      strokeWidth={3.5}
      strokeLinejoin="round"
    >
      {text}
    </text>
  );
}

/**
 * Where the slope sits. Forces all originate at (cx, cy), so the slope is
 * placed such that a block centred there RESTS on it rather than being cut
 * through by it: step half a block-height back along the outward normal,
 * then run the surface through that contact point.
 */
function inclineGeometry(angle: number, cx: number, cy: number, unit: number) {
  const r = (angle * Math.PI) / 180;
  const s = unit * 0.42;
  const base = unit * 1.5;
  const rise = base * Math.tan(r);
  const bx = cx - base / 2;
  const halfBlock = s * 0.5;
  const contactX = cx + Math.sin(r) * halfBlock;
  const contactY = cy + Math.cos(r) * halfBlock;
  const by = contactY + (contactX - bx) * Math.tan(r);
  return { bx, by, base, rise };
}

type Box = { x0: number; y0: number; x1: number; y1: number };

/** Thin boxes along the slope's base and upright, which labels must not sit on. */
function inclineObstacles(angle: number, cx: number, cy: number, unit: number): Box[] {
  const { bx, by, base, rise } = inclineGeometry(angle, cx, cy, unit);
  const t = 4;
  return [
    { x0: bx, y0: by - t, x1: bx + base, y1: by + t },
    { x0: bx + base - t, y0: by - rise, x1: bx + base + t, y1: by },
  ];
}

function Body({
  shape,
  inclineAngle,
  cx,
  cy,
  unit,
}: {
  shape: Spec["shape"];
  inclineAngle: number | null;
  cx: number;
  cy: number;
  unit: number;
}) {
  const s = unit * 0.42;
  const common = { fill: "var(--work-soft)", stroke: STROKE.ink, strokeWidth: 1.5 };

  switch (shape) {
    case "block":
      return <rect x={cx - s * 0.8} y={cy - s * 0.6} width={s * 1.6} height={s * 1.2} rx={3} {...common} />;
    case "sphere":
      return <circle cx={cx} cy={cy} r={s * 0.75} {...common} />;
    case "rod":
      return <rect x={cx - s * 1.3} y={cy - s * 0.16} width={s * 2.6} height={s * 0.32} rx={2} {...common} />;
    case "point":
      return <circle cx={cx} cy={cy} r={4} fill={STROKE.ink} />;
    case "pulley":
      return (
        <g>
          <circle cx={cx} cy={cy} r={s * 0.7} {...common} />
          <circle cx={cx} cy={cy} r={3} fill={STROKE.ink} />
        </g>
      );
    case "incline": {
      const angle = inclineAngle ?? 30;
      const { bx, by, base, rise } = inclineGeometry(angle, cx, cy, unit);

      return (
        <g>
          <path
            d={`M ${bx} ${by} L ${bx + base} ${by} L ${bx + base} ${by - rise} Z`}
            fill="var(--work-soft)"
            stroke={STROKE.ink}
            strokeWidth={1.5}
          />
          <text
            x={bx + base * 0.16}
            y={by - 6}
            fill={STROKE.muted}
            fontSize={12}
            fontFamily="var(--font-mono), monospace"
          >
            {`${angle}°`}
          </text>
          <rect
            x={cx - s * 0.6}
            y={cy - s * 0.5}
            width={s * 1.2}
            height={s}
            rx={3}
            fill="var(--card)"
            stroke={STROKE.ink}
            strokeWidth={1.5}
            transform={`rotate(${-angle} ${cx} ${cy})`}
          />
        </g>
      );
    }
    default:
      return null;
  }
}
