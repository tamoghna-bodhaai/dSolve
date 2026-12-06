"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_EDGE, type PreparedImage, UnsupportedImageError, prepareImage } from "@/lib/image";
import { SAMPLE_H, SAMPLE_W, createWatcher, toGrey } from "@/lib/live-frames";
import { type Quad, findPage, flatten } from "@/lib/page-flatten";

type CameraState = "off" | "starting" | "on" | "blocked";

/**
 * The student's page, through whichever camera is pointed at it. Frames are
 * compared on the device; one is handed up only when new working has appeared
 * and the hand is still. Without a usable camera, the same checks run on
 * photos taken one at a time.
 */
export function LiveCamera({
  ready,
  onCheck,
  onStream,
  auto = false,
  tall = false,
}: {
  /** False while a check is running, the session is paused, or nothing can be checked yet. */
  ready: boolean;
  onCheck: (image: PreparedImage) => void;
  /** Told of each new camera stream, for showing it elsewhere. */
  onStream?: (stream: MediaStream) => void;
  /** Start the camera without waiting to be told. */
  auto?: boolean;
  /** The picture is the main thing on this screen. */
  tall?: boolean;
}) {
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const file = useRef<HTMLInputElement | null>(null);
  const watcher = useRef(createWatcher());
  const starting = useRef(0);
  const capturing = useRef(false);
  const [state, setState] = useState<CameraState>("off");
  const [cameras, setCameras] = useState<string[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  /** The sheet of paper found in the picture, drawn so the student can see what will be read. */
  const [page, setPage] = useState<Quad | null>(null);
  const [size, setSize] = useState({ w: 16, h: 9 });
  const [whole, setWhole] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    starting.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(
    async (deviceId?: string) => {
      stop();
      const turn = starting.current;
      setState("starting");
      setError(null);
      try {
        // Undefined outside HTTPS and localhost, which lands in the catch.
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
            width: { ideal: 2560 },
            height: { ideal: 1440 },
          },
        });
        // The page was left, or another camera picked, while permission was pending.
        if (turn !== starting.current) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        onStream?.(s);
        const track = s.getVideoTracks()[0];
        track.onended = () => setState("off");
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play();
        }
        setCurrent(track.getSettings().deviceId ?? null);
        setState("on");
        // Labels and ids are only complete once permission is granted.
        const all = await navigator.mediaDevices.enumerateDevices();
        setCameras(all.filter((d) => d.kind === "videoinput" && d.deviceId).map((d) => d.deviceId));
      } catch {
        if (turn === starting.current) setState("blocked");
      }
    },
    [stop, onStream],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opening the camera is the external system here
    if (auto) void start();
  }, [auto, start]);

  // A propped-up phone that dims and locks would end the session.
  useEffect(() => {
    if (state !== "on" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock
        .request("screen")
        .then((l) => (gone ? void l.release() : (lock = l)))
        .catch(() => {});
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, [state]);

  const sample = useCallback((): Uint8Array | null => {
    const v = video.current;
    if (!v?.videoWidth) return null;
    const c = document.createElement("canvas");
    c.width = SAMPLE_W;
    c.height = SAMPLE_H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(v, 0, 0, SAMPLE_W, SAMPLE_H);
    return toGrey(ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data);
  }, []);

  const capture = useCallback(async () => {
    const v = video.current;
    const s = sample();
    if (!v || !s || capturing.current) return;
    capturing.current = true;
    try {
      watcher.current.sent(s, Date.now());
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      if (flipped) {
        ctx.translate(c.width, c.height);
        ctx.rotate(Math.PI);
      }
      ctx.drawImage(v, 0, 0);
      // Corners are found in the picture as the camera sees it, so turn them too.
      const found = whole ? null : findPage(s, SAMPLE_W, SAMPLE_H);
      if (found) {
        const q = flipped ? ([2, 3, 0, 1].map((i) => ({ x: 1 - found[i].x, y: 1 - found[i].y })) as Quad) : found;
        const flat = flatten(ctx.getImageData(0, 0, c.width, c.height), q, MAX_EDGE);
        c.width = flat.width;
        c.height = flat.height;
        ctx.putImageData(new ImageData(flat.data, flat.width, flat.height), 0, 0);
      }
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.9));
      if (blob) onCheck(await prepareImage(blob));
    } catch {
      setError("That frame couldn't be captured. Try again.");
    } finally {
      capturing.current = false;
    }
  }, [flipped, onCheck, sample, whole]);

  useEffect(() => {
    if (state !== "on") return;
    const id = setInterval(() => {
      if (document.hidden) return;
      const s = sample();
      setPage(s && !whole ? findPage(s, SAMPLE_W, SAMPLE_H) : null);
      // Keep sampling while a check runs, so stillness is measured throughout.
      if (s && watcher.current.step(s, Date.now()) && ready) void capture();
    }, 900);
    return () => clearInterval(id);
  }, [state, ready, capture, sample, whole]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    try {
      onCheck(await prepareImage(f));
    } catch (e) {
      setError(e instanceof UnsupportedImageError ? e.message : "That photo couldn't be read. Try again.");
    }
  };

  const small = "rounded-md border border-rule bg-card px-3 py-2 font-sans text-sm font-medium text-ink hover:border-work disabled:opacity-40";

  return (
    <section aria-label="Your page" className="flex flex-col gap-2">
      <div className="graph-paper relative overflow-hidden rounded-lg border border-rule-strong bg-card">
        <div className={`relative ${state === "on" ? "block" : "hidden"} ${flipped ? "rotate-180" : ""}`}>
          <video
            ref={video}
            playsInline
            muted
            aria-label="Live view of your page"
            onResize={(e) => setSize({ w: e.currentTarget.videoWidth || 16, h: e.currentTarget.videoHeight || 9 })}
            className={`${tall ? "max-h-[65vh]" : "max-h-[38vh]"} block w-full object-contain`}
          />
          {page ? (
            <svg aria-hidden viewBox={`0 0 ${size.w} ${size.h}`} className="pointer-events-none absolute inset-0 h-full w-full text-work">
              <polygon
                points={page.map((p) => `${p.x * size.w},${p.y * size.h}`).join(" ")}
                fill="none"
                stroke="currentColor"
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : null}
        </div>
        {state !== "on" ? (
          <div className="flex flex-col items-center gap-3 px-5 py-8 text-center">
            <p className="max-w-sm font-sans text-sm text-ink">
              {state === "blocked"
                ? "dSolve can't use a camera here. Allow camera access in your browser and try again, or check your working one photo at a time."
                : "Point the camera at your notebook, with the whole page in view. Checking starts by itself."}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void start()}
                disabled={state === "starting"}
                className="rounded-lg bg-ink px-5 py-3 font-sans text-sm font-medium text-paper hover:opacity-90 disabled:opacity-40"
              >
                {state === "starting" ? "Starting camera…" : state === "blocked" ? "Try the camera again" : "Start camera"}
              </button>
              {state === "blocked" ? (
                <button type="button" disabled={!ready} onClick={() => file.current?.click()} className={small}>
                  Photograph my page
                </button>
              ) : null}
            </div>
            <p className="font-sans text-xs text-ink-2">Pictures of your page are read and then discarded. dSolve never stores them.</p>
          </div>
        ) : null}
      </div>

      {state === "on" ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!ready} onClick={() => void capture()} className={small}>
            Check now
          </button>
          <button type="button" aria-pressed={flipped} onClick={() => setFlipped((f) => !f)} className={small}>
            Turn upside down
          </button>
          {page || whole ? (
            <button type="button" aria-pressed={whole} onClick={() => setWhole((w) => !w)} className={small}>
              {whole ? "Find my page" : "Use whole picture"}
            </button>
          ) : null}
          {cameras.length > 1 ? (
            <button
              type="button"
              onClick={() => void start(cameras[(cameras.indexOf(current ?? "") + 1) % cameras.length])}
              className={small}
            >
              Switch camera
            </button>
          ) : null}
        </div>
      ) : null}
      <input
        ref={file}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error ? <p role="alert" className="font-sans text-sm text-mark">{error}</p> : null}
    </section>
  );
}
