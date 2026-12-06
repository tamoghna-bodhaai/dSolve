import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStudent } from "../admin";
import { leaksAnswer } from "../attempt";
import { InsufficientCreditsError, balanceOf } from "../credits";
import { type LiveRead, type LiveState, applyRuling, dispute, emptyLiveState, reconcile } from "../live";
import { SAMPLE_H, SAMPLE_W, changed, createWatcher } from "../live-frames";
import { extendSession, finishSession, getSession, openSession, payOnce, phoneCode, phoneOwner, walletFor } from "../live-session";
import { isCurrent, markOf, nudgeKey } from "../live-view";
import { type Quad, findPage, projection } from "../page-flatten";
import type { Classification, Solution } from "../schemas";
import { getSolve, insertSolve } from "../solves";
import { startTestDb } from "./helpers/pg";

const read = (lines: string[], o: Partial<LiveRead> = {}): LiveRead => ({
  page: "working",
  lines,
  firstWrongLine: null,
  finalAnswerReached: false,
  finalAnswerMatches: false,
  ...o,
});
const marks = (s: LiveState) => s.lines.map((_, i) => markOf(s, i));

describe("live rulings", () => {
  it("never marks a line on the cheap model's word alone", () => {
    const r = reconcile(emptyLiveState(), read(["a=1", "b=2", "c=3"], { firstWrongLine: 1 }));
    expect(r.confirm).toBe(true);
    expect(r.state.wrong).toBeNull();
    expect(marks(r.state)).toEqual(["ok", "none", "none"]);
  });

  it("keeps a confirmed mistake marked without paying again, until it is fixed", () => {
    const bad = read(["a=1", "b=2"], { firstWrongLine: 1 });
    let s = applyRuling(emptyLiveState(), bad, bad);
    expect(marks(s)).toEqual(["ok", "wrong"]);
    const again = reconcile(s, read(["a=1", "b = 2", "c=3"]));
    expect(again.confirm).toBe(false);
    expect(marks(again.state)).toEqual(["ok", "wrong", "none"]);
    s = again.state;
    const fixed = reconcile(s, read(["a=1", "b=4"]));
    expect(marks(fixed.state)).toEqual(["ok", "ok"]);
  });

  it("does not re-ask about a line the second opinion cleared", () => {
    const accused = read(["a=1", "b=2"], { firstWrongLine: 1 });
    const s = applyRuling(emptyLiveState(), accused, read(["a=1", "b=2"]));
    expect(marks(s)).toEqual(["ok", "ok"]);
    expect(reconcile(s, accused).confirm).toBe(false);
  });

  it("keeps the student's lines when the second opinion words them differently", () => {
    const cheap = read(["$N = mg\\sin 30$", "$N = 9.8$"], { firstWrongLine: 0 });
    const strong = read(["$N = mg\\sin 30$ clarify", "N = mg \\sin 30", "N = 9.8"], { firstWrongLine: 1 });
    const s = applyRuling(emptyLiveState(), cheap, strong);
    expect(s.lines).toEqual(cheap.lines);
    const garbled = applyRuling(emptyLiveState(), cheap, read(["$N = mg\\sin 30$ wait, let me look"], { firstWrongLine: 0 }));
    expect(marks(garbled)).toEqual(["wrong", "none"]);
    expect(reconcile(garbled, cheap)).toMatchObject({ confirm: false, state: { wrong: 0 } });
    expect(s.wrong).toBe(0);
    expect(reconcile(emptyLiveState(), read(["x = \\frac{1}{2}"])).state.lines).toEqual(["$x = \\frac{1}{2}$"]);
  });

  it("finishes only when the second opinion agrees", () => {
    const claim = read(["x=3"], { finalAnswerReached: true, finalAnswerMatches: true });
    const r = reconcile(emptyLiveState(), claim);
    expect(r.confirm).toBe(true);
    expect(r.state.done).toBe(false);
    expect(applyRuling(emptyLiveState(), claim, claim).done).toBe(true);
    expect(applyRuling(emptyLiveState(), claim, read(["x=8"], { finalAnswerReached: true })).done).toBe(false);
  });

  it("never ticks a wrong final answer it cannot explain", () => {
    const claim = read(["a=1", "x=8"], { finalAnswerReached: true });
    const s = applyRuling(emptyLiveState(), claim, claim);
    expect(marks(s)).toEqual(["ok", "none"]);
    const next = reconcile(s, claim);
    expect(next.confirm).toBe(false);
    expect(marks(next.state)).toEqual(["ok", "none"]);
  });

  it("keeps the working when a frame is unreadable, and survives bad indexes", () => {
    const s = reconcile(emptyLiveState(), read(["a=1"])).state;
    expect(reconcile(s, read([], { page: "unreadable" })).state.lines).toEqual(["a=1"]);
    expect(reconcile(s, read(["a=1"], { firstWrongLine: 9 })).confirm).toBe(false);
    expect(reconcile(s, read(["", "a=1", "b=2"], { firstWrongLine: 2 })).state.unsure).toBe(1);
  });

  it("interrupts only when a second pass agrees", () => {
    const bad = read(["$a=1$", "$= \\boxed{b}$"], { firstWrongLine: 1 });
    const done = read(["$x=3$"], { finalAnswerReached: true, finalAnswerMatches: true });
    expect(dispute(bad, read(["q", "$a=1$", "$b$"], { firstWrongLine: 2 }))).toBeNull(); // same ink, other wording
    expect(dispute(bad, read(["$a=1$", "$b$"]))).toBe(1);
    expect(dispute(bad, null)).toBe(1);
    expect(dispute(done, done)).toBeNull();
    expect(dispute(done, read(["$x=8$"], { finalAnswerReached: true }))).toBe(0);
    expect(dispute(read(["$a=1$"]), null)).toBeNull();
  });

  it("spots a hint that states the answer", () => {
    expect(leaksAnswer("So $x = \\frac{1}{2}$ or $x=3$.", "$x = \\frac{1}{2}$ or $x = 3$")).toBe(true);
    expect(leaksAnswer("What makes each bracket zero?", "$x = 3$")).toBe(false);
  });
});

describe("frame watcher", () => {
  const blank = () => new Uint8Array(SAMPLE_W * SAMPLE_H).fill(200);
  const ink = (n: number, v = 120) => {
    const f = blank();
    f.fill(v, 5000, 5000 + n);
    return f;
  };

  it("ignores a brightness change but sees a written line", () => {
    expect(changed(blank(), blank().fill(170))).toBe(0);
    expect(changed(blank(), ink(60))).toBeGreaterThan(0.0015);
  });

  it("waits for stillness and new writing, and spaces checks out", () => {
    const w = createWatcher();
    expect(w.step(blank(), 0)).toBe(false);
    expect(w.step(blank(), 2_000)).toBe(true);
    w.sent(blank(), 2_000);
    expect(w.step(blank(), 20_000)).toBe(false); // nothing new
    expect(w.step(ink(4_000), 21_000)).toBe(false); // hand moving
    expect(w.step(ink(60), 22_000)).toBe(false); // hand just left
    expect(w.step(ink(60), 24_000)).toBe(true);
    w.sent(ink(60), 24_000);
    expect(w.step(ink(120), 27_000)).toBe(true); // one quick follow-up
    w.sent(ink(120), 27_000);
    expect(w.step(ink(180), 30_000)).toBe(false); // but not two
    expect(w.step(ink(180), 32_500)).toBe(true);
    w.sent(ink(180), 32_500);
    // A hand that never rests is checked anyway, eventually.
    for (let at = 33_000; at < 52_000; at += 1_000) expect(w.step(ink(at % 2_000 ? 1_000 : 2_000), at)).toBe(false);
    expect(w.step(ink(9_000), 53_000)).toBe(true);
  });
});

describe("live sessions", () => {
  let t: Awaited<ReturnType<typeof startTestDb>>;
  beforeAll(async () => {
    t = await startTestDb();
  }, 30_000);
  afterAll(async () => t?.stop());

  let n = 0;
  const setup = async (credits: number) => {
    const u = await createStudent({ email: `live${++n}@x.in`, credits, note: "" }, "admin", "");
    const [{ id }] = await t.sql<{ id: string }[]>`SELECT id FROM users WHERE email = ${u.email}`;
    const solveId = await insertSolve({
      userId: id, source: "text", instruction: "", tryFirst: true, status: "ok",
      classification: { questionText: "q" } as Classification,
      solution: { steps: [], finalAnswer: "42" } as unknown as Solution,
      tier: null, meta: null, thumb: null, costUsd: 0, credits: 1,
    });
    await openSession(id, solveId);
    return { id, solveId };
  };

  it("charges once, however many frames arrive", async () => {
    const { id, solveId } = await setup(5);
    expect((await payOnce(id, solveId)).charged).toBe(2);
    expect((await payOnce(id, solveId)).charged).toBe(0);
    expect(await balanceOf(id)).toBe(3);
  });

  it("stays unpaid when credits run out", async () => {
    const { id, solveId } = await setup(1);
    await expect(payOnce(id, solveId)).rejects.toBeInstanceOf(InsufficientCreditsError);
    expect(await getSession(id, solveId)).toMatchObject({ paid: false, credits: 0 });
    expect(await balanceOf(id)).toBe(1);
  });

  it("cannot spend past its cap, and continues only when used up", async () => {
    const { id, solveId } = await setup(10);
    await payOnce(id, solveId);
    const w = walletFor(solveId);
    expect((await extendSession(id, solveId)).ok).toBe(false);
    expect(await w.reserve(0.04)).toBe(true);
    expect(await w.reserve(0.02)).toBe(false);
    await w.settle(0.04, 0.045);
    expect((await extendSession(id, solveId)).ok).toBe(true);
    expect(await balanceOf(id)).toBe(6);
    expect(await w.reserve(0.02)).toBe(true);
  });

  it("is invisible to another student", async () => {
    const a = await setup(5);
    const b = await setup(5);
    expect(await getSession(b.id, a.solveId)).toBeNull();
    expect((await payOnce(b.id, a.solveId)).charged).toBe(0);
  });

  it("lets a phone join with the session's code, and only that", async () => {
    const { id, solveId } = await setup(5);
    const code = await phoneCode(id, solveId);
    expect(await phoneCode(id, solveId)).toBe(code); // a reload keeps the phone connected
    expect(await phoneCode((await setup(5)).id, solveId)).toBeNull();
    expect((await getSession(id, solveId))?.phone).toBe(false);
    expect(await phoneOwner(code)).toMatchObject({ userId: id, solveId });
    expect((await getSession(id, solveId))?.phone).toBe(true);
    for (const bad of [null, "", "x".repeat(24)]) expect(await phoneOwner(bad)).toBeNull();
    await t.sql`UPDATE live_sessions SET phone_expires = now() - interval '1 minute' WHERE solve_id = ${solveId}`;
    expect(await phoneOwner(code)).toBeNull();
    expect(await phoneCode(id, solveId)).not.toBe(code);
  });

  it("drops an unasked hint once the student has moved past it", () => {
    const v = { lines: ["a=1", "b=2"], wrong: 1 };
    const turn = { ask: "", reply: "r", nudge: "mistake" as const, about: nudgeKey(v, "mistake")! };
    expect(isCurrent(v, turn)).toBe(true);
    expect(isCurrent({ lines: ["a=1", "b=4"], wrong: null }, turn)).toBe(false);
    const stuck = { ...turn, nudge: "stuck" as const, about: nudgeKey(v, "stuck")! };
    expect(isCurrent(v, stuck)).toBe(true);
    expect(isCurrent({ lines: [...v.lines, "c=3"], wrong: 1 }, stuck)).toBe(false);
  });

  it("unlocks the solution and records a correct attempt on finishing", async () => {
    const { id, solveId } = await setup(5);
    expect((await getSolve(id, solveId))?.solution.finalAnswer).toBe("");
    await finishSession(id, solveId, { ...emptyLiveState(), lines: ["x = 42"], done: true }, 2);
    const s = await getSolve(id, solveId);
    expect(s?.locked).toBe(false);
    expect(s?.solution.finalAnswer).toBe("42");
    expect(s?.attempts?.[0]).toMatchObject({ verdict: "correct", credits: 2 });
  });
});

describe("finding the page", () => {
  const W = 160;
  const H = 120;
  /** Paints grey levels by position; `f` gets fractions of the frame. */
  const frame = (f: (x: number, y: number) => number) => Uint8Array.from({ length: W * H }, (_, i) => f((i % W) / W, Math.floor(i / W) / H));
  // A page seen at an angle: narrower at the far edge.
  const onPage = (x: number, y: number) => y > 0.2 && y < 0.9 && Math.abs(x - 0.5) < 0.2 + (y - 0.2) * 0.25;

  it("finds a tilted page on a darker desk, with writing on it", () => {
    const q = findPage(frame((x, y) => (onPage(x, y) ? (Math.floor(y * H) % 9 === 0 && Math.abs(x - 0.5) < 0.15 ? 90 : 210) : 80)), W, H);
    expect(q).not.toBeNull();
    expect(q![0].x).toBeCloseTo(0.3, 1);
    expect(q![2].x).toBeCloseTo(0.87, 1);
    expect(q![2].y).toBeCloseTo(0.9, 1);
  });

  it("sends the whole picture rather than risk cropping working away", () => {
    expect(findPage(frame(() => 200), W, H)).toBeNull(); // page fills the frame
    expect(findPage(frame((x, y) => (onPage(x, y) ? 210 : 185)), W, H)).toBeNull(); // pale desk
    expect(findPage(frame((x, y) => (onPage(x, y) ? (x < 0.5 ? 215 : 165) : 60)), W, H)?.[1].x ?? 1).toBeGreaterThan(0.65); // half in shadow
    const hand = (x: number, y: number) => Math.hypot(x - 0.75, y - 0.85) < 0.25;
    expect(findPage(frame((x, y) => (onPage(x, y) && !hand(x, y) ? 210 : 80)), W, H)).toBeNull(); // hand over a corner
  });

  it("maps the unit square onto the corners it was given", () => {
    const q: Quad = [{ x: 10, y: 5 }, { x: 90, y: 12 }, { x: 99, y: 80 }, { x: 2, y: 95 }];
    const at = projection(q);
    ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).forEach(([u, v], i) => {
      expect(at(u, v).x).toBeCloseTo(q[i].x);
      expect(at(u, v).y).toBeCloseTo(q[i].y);
    });
  });
});
