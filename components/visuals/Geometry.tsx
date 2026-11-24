"use client";

import { useEffect, useId, useRef } from "react";
import type { GeometrySpec } from "@/lib/schemas";
import { Figure, STROKE, useWidth } from "./Figure";

type Spec = GeometrySpec;

/** The slice of a JSXGraph point this component actually uses. */
interface JXGPoint {
  setAttribute: (attrs: Record<string, unknown>) => void;
}

/**
 * Coordinate geometry, via JSXGraph. Dynamically imported — JSXGraph reaches
 * for `document` on import, so it cannot be part of a server bundle.
 */
export function Geometry({ spec }: { spec: Spec }) {
  const [boxRef, width] = useWidth<HTMLDivElement>();
  const domId = `jxg-${useId().replace(/[:«»]/g, "")}`;
  const boardRef = useRef<{ free?: () => void } | null>(null);

  const height = Math.round(Math.min(400, Math.max(240, width * 0.75)));

  useEffect(() => {
    let cancelled = false;

    (async () => {
      // jsxgraph ships `export = JXG`, so the ESM interop wrapper may or may
      // not put it on `.default` depending on the bundler. Accept both.
      type JXGModule = typeof import("jsxgraph");
      const mod = (await import("jsxgraph")) as unknown as JXGModule & { default?: JXGModule };
      const JXG = mod.default ?? mod;
      if (cancelled || !document.getElementById(domId)) return;

      // JSXGraph keeps global state per board id; free the previous one before
      // rebuilding, or a re-render leaks boards and ghost elements.
      boardRef.current?.free?.();

      const board = JXG.JSXGraph.initBoard(domId, {
        // JSXGraph wants the corners in [xMin, yMax, xMax, yMin] order.
        boundingbox: [spec.bounds.xMin, spec.bounds.yMax, spec.bounds.xMax, spec.bounds.yMin],
        axis: spec.showAxes,
        showCopyright: false,
        showNavigation: false,
        showInfobox: false,
        keepaspectratio: true,
        // The figure is an illustration, not a manipulable applet. Leaving
        // wheel zoom on would hijack page scrolling over the diagram.
        zoom: { wheel: false, pinchHorizontal: false, pinchVertical: false },
      });
      boardRef.current = board as unknown as { free?: () => void };

      // Points are deduplicated by coordinate so a vertex shared by a polygon
      // and a labelled `point` element is one dot, not two stacked. The label
      // must still be applied to whichever element supplies it — otherwise a
      // polygon drawn first silently swallows the A/B/C names.
      const created = new Map<string, JXGPoint>();
      const point = (x: number, y: number, name = "") => {
        const key = `${x},${y}`;
        const existing = created.get(key);
        if (existing) {
          if (name) existing.setAttribute({ name, withLabel: true });
          return existing;
        }
        const p = board.create("point", [x, y], {
          name,
          fixed: true,
          size: 2,
          strokeColor: STROKE.ink,
          fillColor: STROKE.ink,
          label: { fontSize: 13, offset: [6, 6], cssStyle: "font-family: var(--font-mono)" },
        }) as unknown as JXGPoint;
        created.set(key, p);
        return p;
      };

      for (const el of spec.elements) {
        const style = {
          strokeColor: el.dashed ? STROKE.muted : STROKE.work,
          strokeWidth: 2,
          dash: el.dashed ? 2 : 0,
          fixed: true,
          name: el.label,
          withLabel: Boolean(el.label),
          label: { fontSize: 13, cssStyle: "font-family: var(--font-mono)" },
        };

        try {
          const pts = el.coords.map((c) => point(c.x, c.y));

          switch (el.kind) {
            case "point":
              if (el.coords[0]) point(el.coords[0].x, el.coords[0].y, el.label);
              break;
            case "text":
              if (el.coords[0])
                board.create("text", [el.coords[0].x, el.coords[0].y, el.label], {
                  fontSize: 13,
                  strokeColor: STROKE.ink,
                  cssStyle: "font-family: var(--font-mono)",
                });
              break;
            case "segment":
              if (pts.length >= 2) board.create("segment", [pts[0], pts[1]], style);
              break;
            case "line":
              if (pts.length >= 2) board.create("line", [pts[0], pts[1]], style);
              break;
            case "ray":
              if (pts.length >= 2)
                board.create("line", [pts[0], pts[1]], { ...style, straightFirst: false });
              break;
            case "vector":
              if (pts.length >= 2)
                board.create("arrow", [pts[0], pts[1]], style);
              break;
            case "circle":
              if (el.radius !== null && pts.length >= 1)
                board.create("circle", [pts[0], el.radius], { ...style, fillOpacity: 0 });
              else if (pts.length >= 2)
                board.create("circle", [pts[0], pts[1]], { ...style, fillOpacity: 0 });
              break;
            case "polygon":
              if (pts.length >= 3)
                board.create("polygon", pts, {
                  ...style,
                  fillColor: STROKE.work,
                  fillOpacity: 0.08,
                  borders: { strokeColor: STROKE.work, strokeWidth: 2 },
                });
              break;
            case "angle":
              // Second coordinate is the vertex, per the schema.
              if (pts.length >= 3)
                board.create("angle", [pts[0], pts[1], pts[2]], {
                  ...style,
                  radius: 0.8,
                  fillColor: STROKE.mark,
                  fillOpacity: 0.15,
                  strokeColor: STROKE.mark,
                });
              break;
            case "arc":
              if (pts.length >= 3) board.create("arc", [pts[1], pts[0], pts[2]], style);
              break;
          }
        } catch {
          // One malformed element must not cost the whole figure.
        }
      }
    })();

    return () => {
      cancelled = true;
      boardRef.current?.free?.();
      boardRef.current = null;
    };
  }, [spec, domId, width]);

  return (
    <Figure caption={spec.caption}>
      <div ref={boxRef} className="w-full">
        <div
          id={domId}
          style={{ width: "100%", height }}
          className="jxgbox touch-pan-y"
          role="img"
          aria-label={spec.caption}
        />
      </div>
    </Figure>
  );
}
