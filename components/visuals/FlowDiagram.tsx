"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FlowSpec } from "@/lib/schemas";
import { cssColor } from "@/lib/theme";
import { useResolvedTheme } from "@/lib/use-theme";
import { Figure } from "./Figure";

type Spec = FlowSpec;

/** Reaction mechanisms and process chains, via Mermaid. */
export function FlowDiagram({ spec }: { spec: Spec }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const renderId = `mmd-${useId().replace(/[:«»]/g, "")}`;
  // Mermaid bakes its palette into the SVG it generates, so unlike the
  // `var(--…)` strokes elsewhere it cannot follow a theme change on its own —
  // the diagram has to be rendered again.
  const theme = useResolvedTheme();

  useEffect(() => {
    let cancelled = false;

    (async () => {
      // Clearing the previous error belongs with the retry, not in the effect
      // body — a synchronous setState there cascades an extra render.
      setError(null);
      const mermaid = (await import("mermaid")).default;
      if (cancelled || !hostRef.current) return;

      mermaid.initialize({
        startOnLoad: false,
        // `securityLevel: strict` keeps model-authored labels from carrying
        // click handlers or inline HTML into the page.
        securityLevel: "strict",
        theme: "base",
        fontFamily: "var(--font-sans), sans-serif",
        themeVariables: {
          background: "transparent",
          primaryColor: cssColor("--work-soft", "#eef2fd"),
          primaryBorderColor: cssColor("--work", "#2b55d0"),
          primaryTextColor: cssColor("--ink", "#161b2e"),
          lineColor: cssColor("--ink-2", "#596078"),
          secondaryColor: cssColor("--mark-soft", "#fdf1ef"),
          tertiaryColor: cssColor("--card", "#ffffff"),
        },
      });

      try {
        const { svg } = await mermaid.render(renderId, spec.mermaid.trim());
        if (cancelled || !hostRef.current) return;
        hostRef.current.innerHTML = svg;
        const el = hostRef.current.querySelector("svg");
        if (el) {
          el.removeAttribute("height");
          el.style.maxWidth = "100%";
          el.style.height = "auto";
        }
      } catch (err) {
        if (cancelled) return;
        // Mermaid syntax errors are common in generated output. Show the source
        // so the step still conveys the sequence.
        setError(err instanceof Error ? err.message : "Diagram could not be rendered.");
        // Mermaid leaves a stray error container in the body on failure.
        document.getElementById(`d${renderId}`)?.remove();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [spec.mermaid, renderId, theme]);

  return (
    <Figure caption={spec.caption} scroll>
      {error ? (
        <div className="p-3">
          <p className="mb-2 font-mono text-xs text-mark">Diagram could not be rendered.</p>
          <pre className="scroll-x rounded border border-rule bg-work-soft p-2 font-mono text-xs text-ink-2">
            {spec.mermaid.trim()}
          </pre>
        </div>
      ) : (
        <div ref={hostRef} className="flex min-h-[80px] items-center justify-center p-3" />
      )}
    </Figure>
  );
}
