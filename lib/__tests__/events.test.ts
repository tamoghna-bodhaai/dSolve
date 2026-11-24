import { describe, expect, it } from "vitest";
import { type SolveEvent, encodeEvent, readEvents } from "../events";

/** Feeds bytes through a stream in caller-chosen chunks. */
function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
}

const collect = async (chunks: string[]) => {
  const out: SolveEvent[] = [];
  for await (const e of readEvents(streamOf(chunks))) out.push(e);
  return out;
};

describe("NDJSON transport", () => {
  it("round-trips an event", async () => {
    const ev: SolveEvent = { t: "error", message: "nope", retryable: false };
    expect(await collect([encodeEvent(ev)])).toEqual([ev]);
  });

  it("reassembles an event split across chunk boundaries", async () => {
    // The real failure this guards: a TCP chunk landing mid-token. Without
    // buffering, the partial line parses as garbage and the event is lost.
    const line = encodeEvent({ t: "error", message: "split me", retryable: true });
    const mid = Math.floor(line.length / 2);
    expect(await collect([line.slice(0, mid), line.slice(mid)])).toHaveLength(1);
  });

  it("reads several events delivered in one chunk", async () => {
    const payload =
      encodeEvent({ t: "error", message: "a", retryable: false }) +
      encodeEvent({ t: "error", message: "b", retryable: false });
    expect((await collect([payload])).map((e) => (e.t === "error" ? e.message : ""))).toEqual([
      "a",
      "b",
    ]);
  });

  it("skips a malformed line without dropping the events after it", async () => {
    const payload = `{ not json\n${encodeEvent({ t: "error", message: "survived", retryable: false })}`;
    const events = await collect([payload]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ message: "survived" });
  });

  it("discards an unterminated trailing line", async () => {
    // A dropped connection leaves a half-written object; it must not be
    // surfaced as a real event.
    expect(await collect([`${encodeEvent({ t: "done", meta: null as never })}{"t":"par`])).toHaveLength(1);
  });

  it("ignores blank lines", async () => {
    expect(await collect(["\n\n", encodeEvent({ t: "error", message: "x", retryable: false })])).toHaveLength(1);
  });
});
