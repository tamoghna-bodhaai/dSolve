"use client";

import { Component, type ReactNode, lazy, Suspense } from "react";
import {
  type ChemStructureSpec,
  type CircuitSpec,
  type EnergyLevelSpec,
  type FlowSpec,
  type GeometrySpec,
  type NumberLineSpec,
  type Plot2DSpec,
  type RaySpec,
  type TableSpec,
  type VectorsSpec,
  type Visual as VisualSpec,
  VisualSchema,
} from "@/lib/schemas";

/**
 * Dispatches a validated visual spec to its renderer.
 *
 * Three independent guards, because a diagram is the most likely thing in a
 * solution to be malformed and the least important thing to be fatal:
 *  1. The spec is re-validated here, so a partial object arriving mid-stream
 *     never reaches a renderer expecting complete data.
 *  2. Each renderer is lazy, so a plotting library failing to load costs only
 *     that figure.
 *  3. An error boundary catches anything thrown during render.
 *
 * In every failure the step's prose survives. That is the point.
 */

const Plot2D = lazy(() => import("./Plot2D").then((m) => ({ default: m.Plot2D })));
const Geometry = lazy(() => import("./Geometry").then((m) => ({ default: m.Geometry })));
const VectorDiagram = lazy(() =>
  import("./VectorDiagram").then((m) => ({ default: m.VectorDiagram })),
);
const Circuit = lazy(() => import("./Circuit").then((m) => ({ default: m.Circuit })));
const RayDiagram = lazy(() => import("./RayDiagram").then((m) => ({ default: m.RayDiagram })));
const ChemStructure = lazy(() =>
  import("./ChemStructure").then((m) => ({ default: m.ChemStructure })),
);
const FlowDiagram = lazy(() => import("./FlowDiagram").then((m) => ({ default: m.FlowDiagram })));
const DataTable = lazy(() => import("./DataTable").then((m) => ({ default: m.DataTable })));
const NumberLine = lazy(() => import("./NumberLine").then((m) => ({ default: m.NumberLine })));
const EnergyLevel = lazy(() => import("./EnergyLevel").then((m) => ({ default: m.EnergyLevel })));

function Placeholder({ label }: { label: string }) {
  return (
    <div className="my-4 flex h-28 items-center justify-center rounded-lg border border-dashed border-rule">
      <span className="eyebrow pulsing">{label}</span>
    </div>
  );
}

class FigureBoundary extends Component<{ children: ReactNode; type: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[visual] renderer threw", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="my-4 rounded-lg border border-dashed border-rule p-3">
          <p className="eyebrow">{this.props.type} diagram unavailable</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export function Visual({ spec }: { spec: unknown }) {
  const parsed = VisualSchema.safeParse(spec);
  if (!parsed.success) {
    // Normal during streaming: the object is still arriving. Once the stream
    // completes, a still-invalid spec simply renders nothing and the step prose
    // carries the step.
    return null;
  }

  const v: VisualSpec = parsed.data;
  // The payload lives under the key named by `type`; `caption` is shared, so
  // renderers receive the two merged.
  const payload = v[v.type];
  if (!payload) return null;
  const p = { ...payload, caption: v.caption };

  return (
    <FigureBoundary type={v.type}>
      <Suspense fallback={<Placeholder label={`drawing ${v.type.replace("_", " ")}`} />}>
        {v.type === "plot2d" ? (
          <Plot2D spec={p as Plot2DSpec} />
        ) : v.type === "geometry" ? (
          <Geometry spec={p as GeometrySpec} />
        ) : v.type === "vectors" ? (
          <VectorDiagram spec={p as VectorsSpec} />
        ) : v.type === "circuit" ? (
          <Circuit spec={p as CircuitSpec} />
        ) : v.type === "ray" ? (
          <RayDiagram spec={p as RaySpec} />
        ) : v.type === "chem_structure" ? (
          <ChemStructure spec={p as ChemStructureSpec} />
        ) : v.type === "flow" ? (
          <FlowDiagram spec={p as FlowSpec} />
        ) : v.type === "table" ? (
          <DataTable spec={p as TableSpec} />
        ) : v.type === "numberline" ? (
          <NumberLine spec={p as NumberLineSpec} />
        ) : v.type === "energy_level" ? (
          <EnergyLevel spec={p as EnergyLevelSpec} />
        ) : null}
      </Suspense>
    </FigureBoundary>
  );
}
