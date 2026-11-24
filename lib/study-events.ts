import { redirectToLogin, setBalance } from "./account";
import type { PartialPracticeQuestion, PracticeQuestion } from "./practice";

/**
 * Wire protocol for `/api/tutor` and `/api/practice`: NDJSON, one event per
 * line, the same shape of transport as `/api/solve` (see `events.ts`).
 */
export type StudyEvent =
  | { t: "delta"; text: string }
  | { t: "partial"; questions: PartialPracticeQuestion[] }
  | { t: "set"; questions: PracticeQuestion[] }
  | { t: "done"; costUsd: number }
  /** Credits were charged or refunded; `balance` is what is left. */
  | { t: "credits"; balance: number; charged: number }
  | { t: "error"; message: string };

export const encodeStudyEvent = (e: StudyEvent) => `${JSON.stringify(e)}\n`;

/** Reads an NDJSON body into events; a trailing partial line is dropped. */
export async function* readStudyEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<StudyEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          yield JSON.parse(line) as StudyEvent;
        } catch {
          // skip a malformed line
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/**
 * POSTs to a study route and hands each event to `on`. Resolves when the
 * stream ends; rejects with a student-readable message on failure.
 */
export async function postStudy(
  url: string,
  body: unknown,
  on: (e: StudyEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("Couldn't reach the server. Check your connection and try again.");
  }
  if (res.status === 401) {
    redirectToLogin();
    throw new Error("Please sign in again.");
  }
  if (!res.body) throw new Error("The server sent no response.");
  let ended = false;
  for await (const e of readStudyEvents(res.body)) {
    if (e.t === "credits") setBalance(e.balance);
    if (e.t === "error") throw new Error(e.message);
    if (e.t === "done") ended = true;
    on(e);
  }
  if (!ended && !signal?.aborted) throw new Error("The connection dropped. Try again.");
}
