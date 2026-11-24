"use client";

import { useEffect, useRef, useState } from "react";
import type { ChemStructureSpec } from "@/lib/schemas";
import { useResolvedTheme } from "@/lib/use-theme";
import { Figure } from "./Figure";

type Spec = ChemStructureSpec;

/** Organic structures drawn from SMILES, via smiles-drawer. */
export function ChemStructure({ spec }: { spec: Spec }) {
  // smiles-drawer takes its palette by name at draw time, so a theme change
  // means drawing again.
  const theme = useResolvedTheme();

  return (
    <Figure caption={spec.caption} scroll>
      <div className="flex flex-wrap items-end justify-center gap-5 p-3">
        {spec.molecules.map((m, i) => (
          <Molecule key={`${m.smiles}-${i}`} smiles={m.smiles} label={m.label} theme={theme} />
        ))}
      </div>
    </Figure>
  );
}

function Molecule({
  smiles,
  label,
  theme,
}: {
  smiles: string;
  label: string;
  theme: "light" | "dark";
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    let cancelled = false;
    setFailed(false);

    (async () => {
      type Mod = typeof import("smiles-drawer");
      const mod = (await import("smiles-drawer")) as unknown as Mod & { default?: Mod };
      const SmilesDrawer = (mod.default ?? mod) as unknown as {
        SmiDrawer: new (
          molecule?: object,
          reaction?: object,
        ) => {
          draw: (
            smiles: string,
            target: Element,
            theme?: string,
            success?: (() => void) | null,
            error?: ((e: unknown) => void) | null,
          ) => void;
        };
      };
      if (cancelled || !svgRef.current) return;

      const drawer = new SmilesDrawer.SmiDrawer({
        width: 220,
        height: 180,
        bondThickness: 1.1,
        compactDrawing: false,
        terminalCarbons: true,
      });

      try {
        drawer.draw(smiles, svgRef.current, theme, null, () => setFailed(true));
      } catch {
        setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [smiles, theme]);

  return (
    <figure className="flex flex-col items-center gap-1">
      {/* An invalid SMILES is reported, not hidden — the student should know
          the structure is missing rather than wonder what they can't see. */}
      {failed ? (
        <div className="flex h-[150px] w-[200px] items-center justify-center rounded border border-dashed border-rule px-3 text-center font-mono text-xs text-ink-2">
          Could not draw {smiles}
        </div>
      ) : (
        <svg ref={svgRef} width={220} height={180} aria-label={label || smiles} role="img" />
      )}
      {label ? <figcaption className="font-mono text-xs text-ink-2">{label}</figcaption> : null}
    </figure>
  );
}
