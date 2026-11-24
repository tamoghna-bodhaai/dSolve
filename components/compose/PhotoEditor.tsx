"use client";

import { useRef, useState } from "react";
import { type CropRect, type PreparedImage, clampRect, transformImage } from "@/lib/image";

/**
 * The chosen photo, with the two fixes a phone photo of a worksheet most
 * often needs: turn it upright, and cut it down to the question that matters.
 * Crop is a drag on the photo itself — no separate screen, no handles to hunt
 * for on a small display.
 */
export function PhotoEditor({
  image,
  onChange,
  onRetake,
  busy,
}: {
  image: PreparedImage;
  onChange: (image: PreparedImage) => void;
  onRetake: () => void;
  busy: boolean;
}) {
  const [cropping, setCropping] = useState(false);
  const [rect, setRect] = useState<CropRect | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const apply = async (op: Parameters<typeof transformImage>[1]) => {
    setWorking(true);
    setError(null);
    try {
      onChange(await transformImage(image, op));
      setCropping(false);
      setRect(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't edit the photo.");
    } finally {
      setWorking(false);
    }
  };

  const point = (e: React.PointerEvent) => {
    const r = frame.current!.getBoundingClientRect();
    return { x: Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1), y: Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1) };
  };

  const disabled = busy || working;

  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-hidden rounded-xl border border-rule bg-card">
        <div className="flex justify-center bg-paper">
          <div
            ref={frame}
            className={`relative inline-block overflow-hidden select-none ${cropping ? "cursor-crosshair touch-none" : ""}`}
            onPointerDown={(e) => {
              if (!cropping) return;
              (e.target as Element).setPointerCapture?.(e.pointerId);
              start.current = point(e);
              setRect({ ...start.current, w: 0, h: 0 });
            }}
            onPointerMove={(e) => {
              if (!cropping || !start.current) return;
              const p = point(e);
              const s = start.current;
              setRect({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
            }}
            onPointerUp={() => {
              start.current = null;
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a client-side data URL */}
            <img
              src={image.dataUrl}
              alt="The question you photographed"
              draggable={false}
              className={`block max-h-[52vh] w-auto max-w-full object-contain transition-opacity ${working ? "opacity-50" : ""}`}
            />
            {cropping && rect && rect.w > 0.01 && rect.h > 0.01 ? (
              <div
                className="pointer-events-none absolute border-2 border-work"
                style={{
                  left: `${rect.x * 100}%`,
                  top: `${rect.y * 100}%`,
                  width: `${rect.w * 100}%`,
                  height: `${rect.h * 100}%`,
                  boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.45)",
                }}
              />
            ) : null}
            {cropping && !rect ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
                <span className="rounded-md bg-card px-3 py-1.5 font-sans text-sm text-ink shadow">Drag around the question you want</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-rule px-2 py-1.5">
          {cropping ? (
            <>
              <button
                type="button"
                disabled={disabled || !rect || rect.w < 0.03 || rect.h < 0.03}
                onClick={() => rect && void apply({ crop: clampRect(rect) })}
                className="rounded-md bg-work px-3 py-1.5 font-sans text-xs font-medium text-paper hover:opacity-90 disabled:opacity-40"
              >
                Crop to this
              </button>
              <button type="button" onClick={() => { setCropping(false); setRect(null); }} className={tool}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" disabled={disabled} onClick={() => void apply({ rotate: -90 })} className={tool} aria-label="Rotate left">
                ↺ <span className="hidden sm:inline">Rotate</span>
              </button>
              <button type="button" disabled={disabled} onClick={() => void apply({ rotate: 90 })} className={tool} aria-label="Rotate right">
                ↻
              </button>
              <button type="button" disabled={disabled} onClick={() => setCropping(true)} className={tool}>
                Crop
              </button>
              <button type="button" disabled={busy} onClick={onRetake} className={tool}>
                Retake
              </button>
              <span className="eyebrow ml-auto pr-1">
                {image.width}×{image.height} · {(image.bytes / 1024).toFixed(0)} KB
              </span>
            </>
          )}
        </div>
      </div>
      {error ? <p className="font-sans text-sm text-mark">{error}</p> : null}
    </div>
  );
}

const tool =
  "rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink hover:border-work hover:text-work disabled:opacity-40";
