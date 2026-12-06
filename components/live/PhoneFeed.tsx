"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/history";
import { describe } from "@/lib/live-feed";

const POLL_MS = 300;
const RETRY_MS = 4_000;
const SLOW_MS = 20_000;

/** What the connected phone sees, live. Checking doesn't depend on it. */
export function PhoneFeed({ solveId }: { solveId: string }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [on, setOn] = useState(false);
  const [slow, setSlow] = useState(false);
  const [flipped, setFlipped] = useState(false);

  useEffect(() => {
    let gone = false;
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (f: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        if (!gone) f();
      }, ms);
      timers.add(t);
    };
    const pc = new RTCPeerConnection();
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    const again = () => later(() => pc.connectionState !== "connected" && setAttempt((n) => n + 1), RETRY_MS);

    pc.addTransceiver("video", { direction: "recvonly" });
    pc.ontrack = (e) => {
      if (video.current) video.current.srcObject = e.streams[0] ?? new MediaStream([e.track]);
    };
    pc.onconnectionstatechange = () => {
      if (gone) return;
      setOn(pc.connectionState === "connected");
      // The phone reloaded, slept or changed network: ask afresh.
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") again();
    };

    const wait = async () => {
      try {
        const { answer } = await api<{ answer: string | null }>(`/api/live/feed?solveId=${encodeURIComponent(solveId)}&id=${id}`);
        if (gone) return;
        if (answer) return await pc.setRemoteDescription({ type: "answer", sdp: answer });
      } catch {
        // A dropped request; the next one may get through.
      }
      later(() => void wait(), POLL_MS);
    };
    void (async () => {
      try {
        const sdp = await describe(pc);
        if (gone) return;
        await api("/api/live/feed", { method: "POST", body: JSON.stringify({ solveId, id, sdp }) });
        if (!gone) void wait();
      } catch {
        again();
      }
    })();
    return () => {
      gone = true;
      timers.forEach(clearTimeout);
      pc.close();
    };
  }, [solveId, attempt]);

  useEffect(() => {
    if (on) return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [on]);

  return (
    <section aria-label="Your phone's camera" className="flex flex-col gap-2">
      <div className="graph-paper relative overflow-hidden rounded-lg border border-rule-strong bg-card">
        <video
          ref={video}
          autoPlay
          playsInline
          muted
          aria-label="Live view from your phone"
          className={`max-h-[45vh] w-full object-contain ${on ? "block" : "hidden"} ${flipped ? "rotate-180" : ""}`}
        />
        {!on ? (
          <p className={`px-5 py-10 text-center font-sans text-sm text-ink ${slow ? "" : "pulsing"}`}>
            {slow
              ? "The video isn't getting through. Put your phone and this computer on the same Wi-Fi. Your page is still being checked."
              : "Connecting to your phone's camera"}
          </p>
        ) : null}
      </div>
      {on ? (
        <button
          type="button"
          aria-pressed={flipped}
          onClick={() => setFlipped((f) => !f)}
          className="self-start rounded-md border border-rule bg-card px-3 py-2 font-sans text-sm font-medium text-ink hover:border-work"
        >
          Turn upside down
        </button>
      ) : null}
    </section>
  );
}
