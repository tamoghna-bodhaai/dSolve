"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type ChatMessage, patchSolve } from "@/lib/history";
import type { SavedPracticeSet } from "@/lib/practice";
import type { Classification } from "@/lib/schemas";
import type { StudyContext as WireContext } from "@/lib/study";
import { postStudy } from "@/lib/study-events";
import type { SolutionDraft } from "../SolutionView";

/**
 * Everything the student does with a finished solution — step explanations,
 * the follow-up thread, practice sets — lives here, so `StepCard`, the
 * answer bar and the study panel can all reach it without prop drilling.
 *
 * When the solve is saved (`recordId`), every change is written back to the
 * record, so reopening a solve from history brings its doubts and practice
 * back with it.
 */

export type Depth = "simpler" | "deeper";
export type StudyTab = "ask" | "practice";

export interface Explanation {
  text: string;
  status: "streaming" | "done" | "error";
  error?: string;
}

interface StudyValue {
  context: WireContext;
  classification: Classification;
  /* step explanations */
  explanations: Record<string, Explanation>;
  explain: (step: number, depth: Depth) => void;
  /* follow-ups */
  thread: ChatMessage[];
  threadBusy: boolean;
  threadError: string | null;
  ask: (question: string) => void;
  stopAsking: () => void;
  clearThread: () => void;
  /** Prefills the follow-up box and brings it into view. */
  askAbout: (prefill: string) => void;
  pendingPrefill: string | null;
  consumePrefill: () => void;
  /* practice */
  practice: SavedPracticeSet[];
  savePractice: (set: SavedPracticeSet) => void;
  removePractice: (id: string) => void;
  /* the panel */
  tab: StudyTab;
  setTab: (t: StudyTab) => void;
  openStudy: (t: StudyTab) => void;
  /** The saved record's id, once the save has landed. */
  recordId: string | null;
  /** Where practice lives: its own page once saved, the inline tab before. */
  practiceHref: string | null;
}

const Ctx = createContext<StudyValue | null>(null);

/** Null outside a provider — the dev pages and a still-streaming solve. */
export const useStudy = () => useContext(Ctx);

const keyOf = (step: number, depth: Depth) => `${step}:${depth}`;

/** The solution as the server needs it: text only, no diagrams. */
function toWire(classification: Classification, draft: SolutionDraft): WireContext {
  return {
    classification: {
      subject: classification.subject,
      topic: classification.topic,
      level: classification.level,
      difficulty: classification.difficulty,
      questionType: classification.questionType,
      questionText: classification.questionText,
      options: classification.options ?? [],
    },
    solution: {
      restatement: draft.restatement ?? "",
      given: draft.given ?? [],
      find: draft.find ?? "",
      approach: draft.approach ?? "",
      steps: ((draft.steps ?? []) as { title?: string; body?: string }[]).map((s) => ({
        title: s?.title ?? "",
        body: s?.body ?? "",
      })),
      finalAnswer: draft.finalAnswer ?? "",
      answerChoice: draft.answerChoice ?? null,
    },
  };
}

export function StudyProvider({
  classification,
  solution,
  recordId,
  initial,
  children,
}: {
  classification: Classification;
  solution: SolutionDraft;
  /** The saved record to persist into; null while the save is in flight. */
  recordId: string | null;
  initial?: {
    thread?: ChatMessage[];
    explanations?: Record<string, string>;
    practice?: SavedPracticeSet[];
  };
  children: React.ReactNode;
}) {
  const context = useMemo(() => toWire(classification, solution), [classification, solution]);

  const [explanations, setExplanations] = useState<Record<string, Explanation>>(() =>
    Object.fromEntries(
      Object.entries(initial?.explanations ?? {}).map(([k, text]) => [k, { text, status: "done" as const }]),
    ),
  );
  const [thread, setThread] = useState<ChatMessage[]>(initial?.thread ?? []);
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [practice, setPractice] = useState<SavedPracticeSet[]>(initial?.practice ?? []);
  const [tab, setTab] = useState<StudyTab>("ask");
  const [pendingPrefill, setPendingPrefill] = useState<string | null>(null);

  const askAbort = useRef<AbortController | null>(null);
  const stepAborts = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const aborts = stepAborts.current;
    return () => {
      askAbort.current?.abort();
      aborts.forEach((a) => a.abort());
    };
  }, []);

  /* --------------------------------------------------- persistence */

  // A ref so persistence callbacks see the id that lands after the save.
  const idRef = useRef(recordId);
  useEffect(() => {
    idRef.current = recordId;
  }, [recordId]);

  const persist = useCallback((patch: Parameters<typeof patchSolve>[1]) => {
    if (idRef.current) void patchSolve(idRef.current, patch);
  }, []);

  // Anything done before the save finished is written once the id arrives.
  const latest = useRef({ thread, explanations, practice });
  useEffect(() => {
    latest.current = { thread, explanations, practice };
  });
  useEffect(() => {
    if (!recordId) return;
    const { thread: t, explanations: e, practice: p } = latest.current;
    const done = Object.fromEntries(Object.entries(e).filter(([, v]) => v.status === "done").map(([k, v]) => [k, v.text]));
    if (t.length || Object.keys(done).length || p.length) {
      void patchSolve(recordId, { thread: t, explanations: done, practice: p });
    }
  }, [recordId]);

  /* -------------------------------------------- step explanations */

  const explain = useCallback(
    (step: number, depth: Depth) => {
      const key = keyOf(step, depth);
      const existing = latest.current.explanations[key];
      if (existing && existing.status !== "error") return; // cached or in flight

      const controller = new AbortController();
      stepAborts.current.set(key, controller);
      setExplanations((m) => ({ ...m, [key]: { text: "", status: "streaming" } }));

      let text = "";
      postStudy(
        "/api/tutor",
        { context, solveId: recordId, mode: "step", stepIndex: step, depth },
        (e) => {
          if (e.t === "delta") {
            text += e.text;
            setExplanations((m) => ({ ...m, [key]: { text, status: "streaming" } }));
          }
        },
        controller.signal,
      )
        .then(() => {
          setExplanations((m) => {
            const next = { ...m, [key]: { text, status: "done" as const } };
            persist({
              explanations: Object.fromEntries(
                Object.entries(next).filter(([, v]) => v.status === "done").map(([k, v]) => [k, v.text]),
              ),
            });
            return next;
          });
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setExplanations((m) => ({
            ...m,
            [key]: { text, status: "error", error: err instanceof Error ? err.message : "Something went wrong." },
          }));
        })
        .finally(() => stepAborts.current.delete(key));
    },
    [context, persist, recordId],
  );

  /* ---------------------------------------------------- follow-ups */

  const ask = useCallback(
    (question: string) => {
      const q = question.trim();
      if (!q || threadBusy) return;
      const base = [...latest.current.thread, { role: "user" as const, content: q }];
      setThread([...base, { role: "assistant", content: "" }]);
      setThreadBusy(true);
      setThreadError(null);

      const controller = new AbortController();
      askAbort.current = controller;
      let text = "";
      const finish = (keepPartial: boolean) => {
        setThread(() => {
          const next = keepPartial && text ? [...base, { role: "assistant" as const, content: text }] : base;
          persist({ thread: next });
          return next;
        });
      };

      postStudy(
        "/api/tutor",
        { context, solveId: recordId, mode: "followup", messages: base },
        (e) => {
          if (e.t === "delta") {
            text += e.text;
            setThread([...base, { role: "assistant", content: text }]);
          }
        },
        controller.signal,
      )
        .then(() => finish(true))
        .catch((err: unknown) => {
          // Stopped by the student: keep whatever arrived.
          if (controller.signal.aborted) return finish(true);
          finish(false);
          setThreadError(err instanceof Error ? err.message : "Something went wrong.");
        })
        .finally(() => {
          setThreadBusy(false);
          askAbort.current = null;
        });
    },
    [context, persist, threadBusy, recordId],
  );

  const stopAsking = useCallback(() => askAbort.current?.abort(), []);

  const clearThread = useCallback(() => {
    askAbort.current?.abort();
    setThread([]);
    setThreadError(null);
    persist({ thread: [] });
  }, [persist]);

  /* ------------------------------------------------------ practice */

  const savePractice = useCallback(
    (set: SavedPracticeSet) => {
      setPractice((list) => {
        const i = list.findIndex((s) => s.id === set.id);
        const next = i === -1 ? [...list, set] : list.map((s, j) => (j === i ? set : s));
        persist({ practice: next });
        return next;
      });
    },
    [persist],
  );

  const removePractice = useCallback(
    (id: string) => {
      setPractice((list) => {
        const next = list.filter((s) => s.id !== id);
        persist({ practice: next });
        return next;
      });
    },
    [persist],
  );

  /* --------------------------------------------------------- panel */

  const router = useRouter();
  const practiceHref = recordId ? `/s/${recordId}/practice` : null;

  const openStudy = useCallback((t: StudyTab) => {
    // Practice has its own page; the inline tab is only the fallback for the
    // moment before a fresh solve's save lands.
    if (t === "practice" && idRef.current) {
      router.push(`/s/${idRef.current}/practice`);
      return;
    }
    setTab(t);
    // After the tab renders, so the scroll lands on the right content.
    requestAnimationFrame(() =>
      document.getElementById("study")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
  }, [router]);

  const askAbout = useCallback(
    (prefill: string) => {
      setPendingPrefill(prefill);
      openStudy("ask");
    },
    [openStudy],
  );

  const consumePrefill = useCallback(() => setPendingPrefill(null), []);

  const value = useMemo<StudyValue>(
    () => ({
      context,
      classification,
      explanations,
      explain,
      thread,
      threadBusy,
      threadError,
      ask,
      stopAsking,
      clearThread,
      askAbout,
      pendingPrefill,
      consumePrefill,
      practice,
      savePractice,
      removePractice,
      tab,
      setTab,
      openStudy,
      recordId,
      practiceHref,
    }),
    [
      context,
      classification,
      explanations,
      explain,
      thread,
      threadBusy,
      threadError,
      ask,
      stopAsking,
      clearThread,
      askAbout,
      pendingPrefill,
      consumePrefill,
      practice,
      savePractice,
      removePractice,
      tab,
      openStudy,
      recordId,
      practiceHref,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
