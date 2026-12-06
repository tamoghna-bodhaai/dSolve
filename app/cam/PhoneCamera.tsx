"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LiveCamera } from "@/components/live/LiveCamera";
import { api } from "@/lib/history";
import { answerFeed } from "@/lib/live-feed";
import { type LiveView, statusOf } from "@/lib/live-view";

type Reply = Pick<LiveView, "wrong" | "unsure" | "page" | "done" | "exhausted"> & {
  count: number;
  /** The other screen is asking to see this camera. */
  feed: { id: string; sdp: string } | null;
};

const PING_MS = 1_000;

export function PhoneCamera() {
  const [view, setView] = useState<Reply | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stream = useRef<MediaStream | null>(null);
  const peer = useRef<RTCPeerConnection | null>(null);
  const answered = useRef("");

  const send = useCallback(async (image?: string) => {
    const post = (body: object) =>
      api<Reply>("/api/live/phone", { method: "POST", body: JSON.stringify({ code: window.location.hash.slice(1), ...body }) });
    try {
      const r = await post({ image });
      setView(r);
      if (r.feed && r.feed.id !== answered.current && stream.current) {
        const { id, sdp } = r.feed;
        answered.current = id;
        peer.current?.close();
        const pc = (peer.current = new RTCPeerConnection());
        // Video is a convenience: if it fails, the other screen asks again.
        await answerFeed(pc, sdp, stream.current)
          .then((answer) => post({ feed: { id, sdp: answer } }))
          .catch(() => {
            answered.current = "";
          });
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't reach dSolve.");
    }
  }, []);

  const onStream = useCallback((s: MediaStream) => {
    stream.current = s;
    // Another camera was picked: swap it into the video already playing.
    void peer.current?.getSenders()[0]?.replaceTrack(s.getVideoTracks()[0]).catch(() => {});
  }, []);
  useEffect(() => () => peer.current?.close(), []);

  useEffect(() => {
    const ping = () => {
      if (!document.hidden) void send();
    };
    ping();
    const id = setInterval(ping, PING_MS);
    return () => clearInterval(id);
  }, [send]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-4 py-5">
      {view?.done ? (
        <section className="rise rounded-lg border-2 border-work bg-work-soft p-5">
          <h1 className="font-sans text-xl font-semibold text-ink">You solved it.</h1>
          <p className="mt-1 font-sans text-sm text-ink">The full solution is open on your other screen.</p>
        </section>
      ) : (
        <>
          {view ? (
            <>
              <div aria-live="polite" className="flex items-center gap-3">
                <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full bg-work ${checking ? "pulsing" : ""}`} />
                <p className={`font-sans text-xl font-semibold leading-snug ${view.wrong !== null && !view.exhausted ? "text-mark" : "text-ink"}`}>
                  {view.exhausted ? "Checking is paused. Continue on your other screen." : statusOf(view, checking)}
                </p>
              </div>
              <LiveCamera
                auto
                tall
                onStream={onStream}
                ready={!checking && !view.exhausted}
                onCheck={(image) => {
                  setChecking(true);
                  void send(image.dataUrl).finally(() => setChecking(false));
                }}
              />
            </>
          ) : !error ? (
            <p className="eyebrow pulsing py-8">Connecting</p>
          ) : null}
        </>
      )}
      {error ? <p role="alert" className="font-sans text-sm text-mark">{error}</p> : null}
    </main>
  );
}
