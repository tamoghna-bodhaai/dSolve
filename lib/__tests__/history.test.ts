import { describe, expect, it } from "vitest";
import {
  dayLabel,
  groupByDay,
  matchesQuery,
  parseLegacy,
  type SolveRecord,
  titleOf,
} from "../history";
import type { Classification, Solution } from "../schemas";

const DAY = 86_400_000;

function record(over: Partial<SolveRecord> = {}, cls: Partial<Classification> = {}): SolveRecord {
  return {
    id: "a",
    at: Date.now(),
    tier: null,
    meta: null,
    thumb: null,
    classification: {
      subject: "physics",
      topic: "rotational mechanics",
      level: "jee-main",
      difficulty: 3,
      questionType: "numerical",
      questionText: "A disc of mass $m$ rolls without slipping.",
      options: [],
      multipleQuestions: false,
      questionCount: 1,
      imageIssues: [],
      confidence: 0.9,
      needsVisual: false,
      visualTypes: [],
      selection: [],
      ...cls,
    },
    solution: {
      restatement: "",
      given: [],
      find: "",
      approach: "",
      steps: [],
      finalAnswer: "$a = g/3$",
      answerChoice: null,
      checks: [],
      pitfalls: [],
    } as unknown as Solution,
    ...over,
  };
}

describe("titleOf", () => {
  it("prefers the topic, capitalised", () => {
    expect(titleOf(record())).toBe("Rotational mechanics");
  });

  it("falls back to the question text with LaTeX delimiters stripped", () => {
    const r = record({}, { topic: "" });
    expect(titleOf(r)).toBe("A disc of mass m rolls without slipping.");
  });

  it("never returns an empty string", () => {
    expect(titleOf(record({}, { topic: "", questionText: "" }))).toBe("Untitled question");
  });
});

describe("matchesQuery", () => {
  const r = record();

  it("matches nothing-typed", () => {
    expect(matchesQuery(r, "")).toBe(true);
    expect(matchesQuery(r, "   ")).toBe(true);
  });

  it("is case-insensitive across topic, subject, level, question and answer", () => {
    expect(matchesQuery(r, "ROTATIONAL")).toBe(true);
    expect(matchesQuery(r, "physics")).toBe(true);
    expect(matchesQuery(r, "jee-main")).toBe(true);
    expect(matchesQuery(r, "slipping")).toBe(true);
    expect(matchesQuery(r, "g/3")).toBe(true);
  });

  it("requires every term, so a second word narrows", () => {
    expect(matchesQuery(r, "disc rolls")).toBe(true);
    expect(matchesQuery(r, "disc pendulum")).toBe(false);
  });
});

describe("dayLabel", () => {
  const now = new Date("2026-11-24T15:00:00").getTime();

  it("names today and yesterday", () => {
    expect(dayLabel(new Date("2026-11-24T02:00:00").getTime(), now)).toBe("Today");
    expect(dayLabel(new Date("2026-11-23T23:30:00").getTime(), now)).toBe("Yesterday");
  });

  it("treats a future timestamp as today rather than a negative day count", () => {
    expect(dayLabel(now + 60_000, now)).toBe("Today");
  });

  it("uses a weekday name inside the last week", () => {
    // Four days back: a weekday, not a date and not "Yesterday".
    const label = dayLabel(now - 4 * DAY, now);
    expect(label).not.toBe("Today");
    expect(label).not.toBe("Yesterday");
    expect(label).toMatch(/day$/);
  });

  it("uses a date beyond a week, and adds the year beyond this one", () => {
    expect(dayLabel(new Date("2026-03-02T10:00:00").getTime(), now)).toContain("2");
    expect(dayLabel(new Date("2025-03-02T10:00:00").getTime(), now)).toContain("2025");
  });
});

describe("groupByDay", () => {
  const now = new Date("2026-11-24T15:00:00").getTime();

  it("buckets consecutive same-day records together, order preserved", () => {
    const groups = groupByDay(
      [
        record({ id: "1", at: now - 1_000 }),
        record({ id: "2", at: now - 2_000 }),
        record({ id: "3", at: now - DAY }),
      ],
      now,
    );
    expect(groups.map((g) => g.label)).toEqual(["Today", "Yesterday"]);
    expect(groups[0].items.map((r) => r.id)).toEqual(["1", "2"]);
    expect(groups[1].items.map((r) => r.id)).toEqual(["3"]);
  });

  it("returns nothing for an empty list", () => {
    expect(groupByDay([], now)).toEqual([]);
  });
});

describe("parseLegacy", () => {
  it("ignores absent, malformed and non-array input", () => {
    expect(parseLegacy(null)).toEqual([]);
    expect(parseLegacy("not json")).toEqual([]);
    expect(parseLegacy('{"a":1}')).toEqual([]);
  });

  it("converts a v1 localStorage entry, preserving its id and timestamp", () => {
    const raw = JSON.stringify([
      {
        id: "old-1",
        at: 1_700_000_000_000,
        subject: "chemistry",
        topic: "equilibrium",
        level: "neet",
        finalAnswer: "A",
        questionText: "Find $K_c$.",
        solution: { finalAnswer: "A", steps: [] },
      },
    ]);
    const [r] = parseLegacy(raw);
    expect(r.id).toBe("old-1");
    expect(r.at).toBe(1_700_000_000_000);
    expect(r.classification.subject).toBe("chemistry");
    expect(r.classification.topic).toBe("equilibrium");
    expect(r.thumb).toBeNull();
  });

  it("marks the fields the old format never stored as unknown, not as data", () => {
    const raw = JSON.stringify([{ at: 1, topic: "x", solution: { steps: [] } }]);
    const [r] = parseLegacy(raw);
    // A fabricated difficulty of 3 would render a confident, wrong meter.
    expect(r.classification.difficulty).toBe(0);
    expect(r.classification.confidence).toBe(0);
  });

  it("skips entries with no solution to show", () => {
    const raw = JSON.stringify([{ at: 1, topic: "x" }, null, "nope"]);
    expect(parseLegacy(raw)).toEqual([]);
  });
});
