"use client";

import { useEffect, useState } from "react";
import { encode } from "uqr";
import { api } from "@/lib/history";

/** The QR code that turns a phone into this session's camera. */
export function PhoneLink({ solveId, onUseThis }: { solveId: string | null; onUseThis: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!solveId) return;
    let gone = false;
    api<{ path: string; origin: string | null }>("/api/live/pair", { method: "POST", body: JSON.stringify({ solveId }) })
      .then((r) => {
        const local = ["localhost", "127.0.0.1"].includes(window.location.hostname);
        if (!gone) setUrl(((local && r.origin) || window.location.origin) + r.path);
      })
      .catch((e: unknown) => !gone && setError(e instanceof Error ? e.message : "Couldn't make a code for your phone."));
    return () => {
      gone = true;
    };
  }, [solveId]);

  const qr = url ? encode(url, { border: 2 }) : null;
  return (
    <section aria-label="Connect your phone" className="graph-paper flex flex-col items-center gap-5 rounded-lg border border-rule-strong bg-card p-5 sm:flex-row">
      <div className="grid h-44 w-44 shrink-0 place-items-center rounded-md bg-white">
        {qr ? (
          // Black on white in either theme: phone cameras need the contrast.
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code for your phone" className="h-full w-full" shapeRendering="crispEdges">
            <path fill="#000" d={qr.data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("")} />
          </svg>
        ) : (
          <span className="eyebrow pulsing px-4 text-center" style={{ color: "#555" }}>{error ? "No code" : "Preparing"}</span>
        )}
      </div>
      <div className="flex flex-col items-start gap-3">
        <h2 className="font-sans text-xl font-semibold text-ink">Use your phone as the camera</h2>
        <p className="font-sans text-sm text-ink">
          Scan this, then stand your phone up so it can see your notebook. Marks and hints appear here by themselves as you write.
        </p>
        {error ? <p role="alert" className="font-sans text-sm text-mark">{error}</p> : null}
        <button type="button" onClick={onUseThis} className="font-sans text-sm font-medium text-work hover:underline">
          Use this device&apos;s camera instead
        </button>
      </div>
    </section>
  );
}
