import { afterEach, expect, it } from "vitest";
import type { PostHog } from "posthog-node";
import { setAnalyticsClient, track } from "../analytics";
import { logUsage } from "../usage";

type Captured = { distinctId: string; event: string; properties: Record<string, unknown> };

function fakeClient() {
  const sent: Captured[] = [];
  setAnalyticsClient({ capture: (m: Captured) => sent.push(m) } as unknown as PostHog);
  return sent;
}

afterEach(() => setAnalyticsClient(undefined));

it("sends nothing without a user or without a key", () => {
  const sent = fakeClient();
  track(null, "solve_ok");
  expect(sent).toHaveLength(0);
  setAnalyticsClient(null); // no key configured
  expect(() => track("u1", "solve_ok")).not.toThrow();
});

it("usage events carry outcome and cost, never the error text (it can quote the question)", async () => {
  const sent = fakeClient();
  // No DB in this file: the insert fails and is logged; the event must still go out.
  await logUsage({
    userId: "u1",
    kind: "solve",
    status: "failed",
    credits: 1,
    costUsd: 0.004,
    ms: 1234.6,
    calls: [{ role: "solver", model: "google/gemini-3.8-flash", ms: 1200, cost: 0.004, estimated: false }],
    error: "Could not parse: A block of mass 2 kg slides down",
  });
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    distinctId: "u1",
    event: "solve_failed",
    properties: { credits: 1, cost_usd: 0.004, ms: 1235, models: ["google/gemini-3.8-flash"], source: "server" },
  });
  expect(JSON.stringify(sent[0])).not.toContain("block of mass");
});
