"use client";

import { useEffect, useRef } from "react";
import type { Plot2DSpec } from "@/lib/schemas";
import { Figure, useWidth } from "./Figure";

type Spec = Plot2DSpec;

const SERIES = ["var(--work)", "var(--mark)", "#1b9e77", "#8c54c4"];

/**
 * Function graphs, via function-plot (d3 under the hood).
 *
 * Loaded dynamically: function-plot touches `document` at import time, so a
 * static import would break the server render of any page holding a graph.
 */
export function Plot2D({ spec }: { spec: Spec }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const targetRef = useRef<HTMLDivElement | null>(null);
  const errorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const target = targetRef.current;
    if (!target) return;

    let cancelled = false;
    const height = Math.round(Math.min(360, Math.max(220, width * 0.62)));

    (async () => {
      const { default: functionPlot } = await import("function-plot");
      if (cancelled || !targetRef.current) return;

      target.innerHTML = "";
      if (errorRef.current) errorRef.current.textContent = "";

      try {
        functionPlot({
          target,
          width,
          height,
          grid: true,
          disableZoom: false,
          xAxis: {
            domain: [spec.xDomain.min, spec.xDomain.max],
            label: spec.xLabel || undefined,
          },
          yAxis: spec.yDomain
            ? { domain: [spec.yDomain.min, spec.yDomain.max], label: spec.yLabel || undefined }
            : { label: spec.yLabel || undefined },
          data: [
            ...spec.fns.map((f, i) => ({
              fn: f.expr,
              color: SERIES[i % SERIES.length],
              // A shaded region is a definite integral; render it as such.
              ...(spec.shade.some((s) => s.fnIndex === i)
                ? {
                    range: [
                      spec.shade.find((s) => s.fnIndex === i)!.from,
                      spec.shade.find((s) => s.fnIndex === i)!.to,
                    ] as [number, number],
                    closed: true,
                  }
                : {}),
            })),
            // Scatter last so marked points draw over any shaded region.
            ...spec.points.map((p) => ({
              points: [[p.x, p.y]] as [number, number][],
              fnType: "points" as const,
              graphType: "scatter" as const,
              color: "var(--mark)",
              attr: { r: 4 },
            })),
          ],
          // No `annotations`: function-plot draws them as full-height vertical
          // rules with rotated text at the top, which reads as clutter rather
          // than as a label on the point. The marked points are listed under
          // the chart instead, where they can be read straight.
        });
      } catch (err) {
        // A bad expression ("x^" or a stray LaTeX command) must not blank the
        // step. Say what failed and let the prose carry the step.
        if (errorRef.current) {
          errorRef.current.textContent = `Could not plot ${spec.fns
            .map((f) => f.expr)
            .join(", ")}${err instanceof Error ? ` — ${err.message}` : ""}`;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [spec, width]);

  return (
    <Figure caption={spec.caption}>
      <div ref={boxRef} className="w-full px-1 pt-2">
        <div ref={targetRef} className="plot-target [&_svg]:max-w-full" />
        <div ref={errorRef} className="px-2 pb-2 font-mono text-xs text-mark" />
        {spec.points.some((p) => p.label) ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 px-3 pt-1">
            {spec.points
              .filter((p) => p.label)
              .map((p, i) => (
                <li key={i} className="flex items-center gap-1.5 font-mono text-xs text-ink-2">
                  <span aria-hidden className="h-2 w-2 rounded-full bg-mark" />
                  {p.label}
                </li>
              ))}
          </ul>
        ) : null}
        {spec.fns.length > 1 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 px-3 pb-3 pt-1">
            {spec.fns.map((f, i) => (
              <li key={f.expr} className="flex items-center gap-1.5 font-sans text-xs text-ink-2">
                <span
                  aria-hidden
                  className="h-0.5 w-4 rounded-full"
                  style={{ background: SERIES[i % SERIES.length] }}
                />
                {f.label || f.expr}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Figure>
  );
}
