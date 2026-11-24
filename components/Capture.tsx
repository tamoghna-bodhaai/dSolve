"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type PreparedImage, UnsupportedImageError, imageFromClipboard, prepareImage } from "@/lib/image";

/**
 * Getting the photo in.
 *
 * Three routes, because the two audiences arrive differently: a phone user
 * taps straight into the rear camera, a desktop user drags a screenshot in or
 * pastes it. All three converge on `prepareImage`, which downscales before
 * anything leaves the device.
 */
export function Capture({
  onPicked,
  busy,
}: {
  /** A photo was chosen and prepared; the composer takes it from here. */
  onPicked: (image: PreparedImage) => void;
  busy: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [working, setWorking] = useState(false);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const accept = useCallback(async (file: File | Blob | null) => {
    if (!file) return;
    setError(null);
    setWorking(true);
    try {
      onPicked(await prepareImage(file));
    } catch (err) {
      setError(
        err instanceof UnsupportedImageError
          ? err.message
          : "That image couldn't be read. Try taking the photo again.",
      );
    } finally {
      setWorking(false);
    }
  }, [onPicked]);

  // Paste is the fastest desktop path and costs nothing to support.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return;
      const file = imageFromClipboard(e.clipboardData?.items ?? null);
      if (file) {
        e.preventDefault();
        void accept(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [accept, busy]);

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void accept(e.dataTransfer.files?.[0] ?? null);
        }}
        className={`graph-paper flex flex-col items-center justify-center gap-5 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors sm:py-16 ${
          dragging ? "border-work bg-work-soft" : "border-rule-strong"
        }`}
      >
        <svg
          aria-hidden
          width="40"
          height="40"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--ink-2)"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.2a2 2 0 0 0 1.7-.95l.5-.8A2 2 0 0 1 10.6 3h2.8a2 2 0 0 1 1.7.95l.5.8A2 2 0 0 0 17.3 6h1.2A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z" />
          <circle cx="12" cy="13" r="3.6" />
        </svg>

        <div className="flex flex-col gap-1">
          <p className="font-sans text-lg font-medium text-ink">
            {working ? "Reading your photo…" : "Photograph your question"}
          </p>
          <p className="font-sans text-sm text-ink-2">
            A whole page is fine — you can crop it, or tell dSolve which questions to do.
          </p>
        </div>

        <div className="flex w-full max-w-xs flex-col gap-2.5">
          <button
            type="button"
            onClick={() => cameraRef.current?.click()}
            disabled={working}
            className="rounded-lg bg-ink px-4 py-3.5 font-sans text-base font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            Take a photo
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={working}
            className="rounded-lg border border-rule-strong bg-card px-4 py-3 font-sans text-sm font-medium text-ink hover:border-work disabled:opacity-50"
          >
            Choose an image
          </button>
        </div>

        <p className="hidden font-sans text-xs text-ink-2 sm:block">
          or drop an image here, or paste with{" "}
          <kbd className="rounded border border-rule bg-card px-1 py-0.5 font-mono text-[0.6875rem]">
            Ctrl&nbsp;V
          </kbd>
        </p>

        {/* `capture` sends phones straight to the rear camera; desktop browsers
            ignore it and open the file picker, so one input serves both. */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void accept(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void accept(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </div>

      {error ? (
        <p role="alert" className="font-sans text-sm text-mark">
          {error}
        </p>
      ) : null}
    </div>
  );
}
