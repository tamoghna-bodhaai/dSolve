"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { MathMarkdown } from "@/components/MathMarkdown";
import { setBalance, useAccount } from "@/lib/account";
import { api, tryFirstAction } from "@/lib/history";
import type { PreparedImage } from "@/lib/image";
import { type LiveView, type Nudge, isCurrent, nudgeKey, statusOf } from "@/lib/live-view";
import type { Classification } from "@/lib/schemas";
import { LiveCamera } from "./LiveCamera";
import { LiveLines } from "./LiveLines";
import { PhoneFeed } from "./PhoneFeed";
import { PhoneLink } from "./PhoneLink";

interface Reply {
  live: LiveView;
  balance?: number | null;
}

const HINT = "Give me a hint for my next step.";

/** How long without a new line before the tutor offers a nudge. */
const STUCK_MS = 60_000;
const POLL_MS = 1_000;

/**
 * Working a question with the tutor watching. `solveId` is null while the
 * hidden solution is still being written: the question and camera are already
 * usable, and checking begins the moment there is something to check against.
 */
export function LiveSession({ solveId, classification }: { solveId: string | null; classification: Classification }) {
  const router = useRouter();
  const account = useAccount();
  const [live, setLive] = useState<LiveView | null>(null);
  /** A laptop's camera faces the student, not the desk, so there a phone does the watching. */
  const [here, setHere] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
  const [checking, setChecking] = useState(false);
  const [asking, setAsking] = useState(false);
  const [ask, setAsk] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmGiveUp, setConfirmGiveUp] = useState(false);
  const price = account?.prices.live ?? 2;

  const post = useCallback(async (path: string, body: object) => {
    const r = await api<Reply>(`/api/live${path}`, { method: "POST", body: JSON.stringify(body) });
    if (typeof r.balance === "number") setBalance(r.balance);
    setLive(r.live);
    return r;
  }, []);

  useEffect(() => {
    if (!solveId) return;
    let gone = false;
    api<Reply>("/api/live", { method: "POST", body: JSON.stringify({ solveId }) })
      .then((r) => !gone && setLive(r.live))
      .catch((e: unknown) => !gone && setError(e instanceof Error ? e.message : "Couldn't start the session."));
    return () => {
      gone = true;
    };
  }, [solveId]);

  const open = !!live && !live.done;

  // With a phone watching, its results are picked up from the server. So are
  // the lines read from this device's own picture while they are being judged.
  useEffect(() => {
    if (!solveId || !open || (here && !checking)) return;
    let gone = false;
    const id = setInterval(() => {
      if (document.hidden) return;
      api<Reply>(`/api/live?solveId=${encodeURIComponent(solveId)}`)
        .then((r) => {
          if (gone) return;
          setLive(r.live);
          if (typeof r.balance === "number") setBalance(r.balance);
        })
        .catch(() => {});
    }, POLL_MS);
    return () => {
      gone = true;
      clearInterval(id);
    };
  }, [solveId, open, here, checking]);

  // The tutor speaks first: at a confirmed mistake, or when the page goes quiet.
  // The server says each thing once, so a reload doesn't repeat it.
  const said = useRef(new Set<string>());
  const nudge = useCallback(
    (why: Nudge, about: string) => {
      const key = `${why}:${about}`;
      if (said.current.has(key)) return;
      said.current.add(key);
      post("/ask", { solveId, nudge: why }).catch(() => {});
    },
    [post, solveId],
  );
  const active = open && live.paid && !live.exhausted;
  const mistake = active ? nudgeKey(live, "mistake") : null;
  const progress = active ? nudgeKey(live, "stuck") : null;
  useEffect(() => {
    if (mistake !== null) nudge("mistake", mistake);
  }, [mistake, nudge]);
  useEffect(() => {
    if (progress === null) return;
    const id = setTimeout(() => {
      if (!document.hidden) nudge("stuck", progress);
    }, STUCK_MS);
    return () => clearTimeout(id);
  }, [progress, nudge]);

  const run = async (work: () => Promise<unknown>, busy: (b: boolean) => void) => {
    busy(true);
    setError(null);
    try {
      await work();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
      return false;
    } finally {
      busy(false);
    }
  };

  const check = (image: PreparedImage) =>
    void run(async () => {
      await post("/check", { solveId, image: image.dataUrl });
    }, setChecking);

  const sendAsk = async (text: string) => {
    if (!text.trim()) return;
    if (await run(() => post("/ask", { solveId, ask: text }), setAsking)) setAsk("");
  };

  const giveUp = () =>
    void run(async () => {
      if (!solveId) return;
      await tryFirstAction(solveId, "give-up");
      router.push(`/s/${solveId}`);
    }, setAsking);

  const thread = live?.thread ?? [];
  const latest = thread[thread.length - 1];
  const turn = live && latest && isCurrent(live, latest) ? latest : null;
  const reading = checking || !!live?.checking;
  const paused = !!live?.exhausted && !live.done;

  return (
    <div className="flex flex-col gap-5">
      <details open className="rounded-lg border border-rule bg-card">
        <summary className="eyebrow cursor-pointer px-4 py-3">The question</summary>
        <div className="px-4 pb-4">
          <MathMarkdown className="text-ink">{classification.questionText}</MathMarkdown>
          {classification.options.length ? (
            <ol className="mt-2 grid gap-1 sm:grid-cols-2">
              {classification.options.map((o, i) => (
                <li key={i} className="flex gap-2 text-sm">
                  <span className="font-mono text-ink-2">{String.fromCharCode(65 + i)})</span>
                  <MathMarkdown className="text-ink">{o}</MathMarkdown>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </details>

      {live?.done ? (
        <section className="rise rounded-lg border-2 border-work bg-work-soft p-5">
          <h2 className="font-sans text-xl font-semibold text-ink">You solved it.</h2>
          <p className="mt-1 font-sans text-sm text-ink">Your final answer is right. Compare your method with the full solution.</p>
          <Link
            href={`/s/${solveId}`}
            className="mt-4 inline-block rounded-lg bg-ink px-5 py-3 font-sans text-sm font-medium text-paper hover:opacity-90"
          >
            See the full solution
          </Link>
        </section>
      ) : !live && error ? (
        <Link href={solveId ? `/s/${solveId}` : "/live"} className="font-sans text-sm font-medium text-work hover:underline">
          Back to the question
        </Link>
      ) : (
        <>
          {here ? (
            <LiveCamera auto ready={!!live && !checking && !paused} onCheck={check} />
          ) : live?.phone && solveId ? (
            <PhoneFeed solveId={solveId} />
          ) : (
            <PhoneLink solveId={live ? solveId : null} onUseThis={() => setHere(true)} />
          )}

          {/* Read at arm's length, while writing. */}
          <div aria-live="polite" className="flex items-center gap-3">
            <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full bg-work ${reading || !live ? "pulsing" : ""}`} />
            <p className={`font-sans text-xl font-semibold leading-snug ${live?.wrong != null && !paused ? "text-mark" : "text-ink"}`}>
              {paused ? "Checking is paused." : live && !here && !live.phone && !live.lines.length ? "Waiting for your phone." : live ? statusOf({ ...live, count: live.lines.length }, reading) : "Getting your tutor ready. Start working."}
            </p>
          </div>

          {paused ? (
            <div className="rounded-lg border border-rule bg-card p-4">
              {live.paid ? (
                <>
                  <p className="font-sans text-sm text-ink">This session has used all its checks. Your working is kept.</p>
                  <button
                    type="button"
                    disabled={asking || (account ? account.credits < price : false)}
                    onClick={() => void run(() => post("", { solveId, action: "continue" }), setAsking)}
                    className="mt-3 rounded-lg bg-ink px-4 py-3 font-sans text-sm font-medium text-paper hover:opacity-90 disabled:opacity-40"
                  >
                    Keep checking · {price} credit{price === 1 ? "" : "s"}
                  </button>
                </>
              ) : (
                <p className="font-sans text-sm text-ink">
                  dSolve couldn&apos;t read your page, so you haven&apos;t been charged for this session.{" "}
                  <Link href={`/s/${solveId}`} className="font-medium text-work hover:underline">
                    Upload a photo of your working instead
                  </Link>
                </p>
              )}
            </div>
          ) : null}
        </>
      )}

      {error ? <p role="alert" className="font-sans text-sm text-mark">{error}</p> : null}

      {live?.lines.length ? (
        <section aria-label="Your working">
          <LiveLines live={live} />
        </section>
      ) : null}

      {live && !live.done ? (
        <section aria-label="Ask for help" className="flex flex-col gap-3 border-t border-rule pt-4">
          {turn ? (
            <div className="rise rounded-lg border border-rule bg-card p-4">
              {turn.ask && turn.ask !== HINT ? <p className="mb-1.5 font-sans text-xs text-ink-2">{turn.ask}</p> : null}
              <MathMarkdown className="text-ink">{turn.reply}</MathMarkdown>
            </div>
          ) : null}
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendAsk(ask);
            }}
          >
            <button
              type="button"
              disabled={asking || paused}
              onClick={() => void sendAsk(HINT)}
              className="rounded-lg bg-ink px-4 py-3 font-sans text-sm font-medium text-paper hover:opacity-90 disabled:opacity-40"
            >
              {asking ? "Thinking…" : "Give me a hint"}
            </button>
            <input
              value={ask}
              onChange={(e) => setAsk(e.target.value.slice(0, 500))}
              disabled={paused}
              aria-label="Ask about your working"
              placeholder="Or ask a question"
              className="min-w-40 flex-1 rounded-lg border border-rule bg-card px-3 py-2 font-sans text-sm text-ink placeholder:text-ink-2 focus:border-work focus:outline-none"
            />
            <button
              type="submit"
              disabled={asking || paused || !ask.trim()}
              className="rounded-lg border border-rule-strong px-4 py-3 font-sans text-sm font-medium text-ink hover:border-work disabled:opacity-40"
            >
              Ask
            </button>
          </form>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-sans text-xs text-ink-2">
              {live.paid ? "Hints are included in this session." : `${price} credit${price === 1 ? "" : "s"}, taken at the first check or hint.`}
            </p>
            {confirmGiveUp ? (
              <span className="flex items-center gap-3">
                <button type="button" disabled={asking} onClick={giveUp} className="rounded-md bg-mark px-3 py-2 font-sans text-sm font-medium text-on-mark hover:opacity-90">
                  Yes, show me
                </button>
                <button type="button" onClick={() => setConfirmGiveUp(false)} className="font-sans text-sm text-ink-2 hover:text-ink">
                  Keep trying
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmGiveUp(true)} className="font-sans text-sm font-medium text-ink-2 hover:text-mark">
                I&apos;m stuck. Show me the solution
              </button>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
