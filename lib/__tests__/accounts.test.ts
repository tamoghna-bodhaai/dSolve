import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createStudent, resetCode, updateStudent } from "../admin";
import {
  MAX_FAILS_PER_ACCOUNT,
  generateCode,
  hashCode,
  loginAdmin,
  loginStudent,
  requireUser,
  verifyCode,
} from "../auth";
import { cfg, cfgInt, setOverrides } from "../config";
import { InsufficientCreditsError, adjust, balanceOf, charge, refund } from "../credits";
import { saveSettings } from "../settings";
import { deleteSolve, getSolve, insertSolve, listSolves, markSolve, patchSolve } from "../solves";
import type { Classification, Solution } from "../schemas";
import { startTestDb } from "./helpers/pg";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
}, 30_000);
afterAll(async () => t?.stop());

let ipSeq = 0;
const login = (email: string, code: string) =>
  loginStudent({ email, code, ip: `10.0.0.${++ipSeq}`, userAgent: "vitest" });

const cookieReq = (token: string) => new Request("http://x/api", { headers: { cookie: `ds_session=${token}` } });

describe("codes", () => {
  it("are five digits, leading zeros kept", () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{5}$/);
  });
  it("hash and verify; a wrong code fails", async () => {
    const h = await hashCode("04217");
    expect(h).not.toContain("04217");
    expect(await verifyCode("04217", h)).toBe(true);
    expect(await verifyCode("04218", h)).toBe(false);
  });
});

describe("student sign-in", () => {
  it("accepts the issued code, case-insensitive email, and the session authenticates", async () => {
    const s = await createStudent({ email: "Asha@School.in", credits: 5, note: "" }, "admin", "");
    expect(s.email).toBe("asha@school.in");
    const r = await login("ASHA@school.in ", s.code);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const session = await requireUser(cookieReq(r.token));
    expect(session.email).toBe("asha@school.in");
  });

  it("gives the same error for an unknown email and a wrong code", async () => {
    await createStudent({ email: "b@x.in", credits: 0, note: "" }, "admin", "");
    const a = await login("nobody@x.in", "12345");
    const b = await login("b@x.in", "00000");
    expect(a.ok || b.ok).toBe(false);
    if (!a.ok && !b.ok) expect(a.error).toBe(b.error);
  });

  it(`locks the account after ${MAX_FAILS_PER_ACCOUNT} misses, even against the right code`, async () => {
    const s = await createStudent({ email: "lock@x.in", credits: 0, note: "" }, "admin", "");
    const wrong = s.code === "11111" ? "22222" : "11111";
    for (let i = 0; i < MAX_FAILS_PER_ACCOUNT; i++) expect((await login("lock@x.in", wrong)).ok).toBe(false);
    const r = await login("lock@x.in", s.code);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(429);
    // An admin reset clears the lock and issues a new code.
    const fresh = await resetCode((await t.sql`SELECT id FROM users WHERE email = 'lock@x.in'`)[0].id, "admin", "");
    expect((await login("lock@x.in", fresh.code)).ok).toBe(true);
  });

  it("throttles one IP across many emails", async () => {
    const ip = "10.9.9.9";
    let last;
    for (let i = 0; i < 21; i++) last = await loginStudent({ email: `x${i}@y.in`, code: "12345", ip, userAgent: "" });
    expect(last && !last.ok && last.status).toBe(429);
  });

  it("disabling a student kills their live sessions", async () => {
    const s = await createStudent({ email: "off@x.in", credits: 0, note: "" }, "admin", "");
    const r = await login("off@x.in", s.code);
    if (!r.ok) throw new Error("login failed");
    await updateStudent(s.id, { status: "disabled" }, "admin", "");
    await expect(requireUser(cookieReq(r.token))).rejects.toThrow();
  });
});

describe("admin sign-in", () => {
  beforeEach(() => {
    process.env.DSOLVE_ADMIN_EMAIL = "head@dsolve.in";
    process.env.DSOLVE_ADMIN_CODE = "correct-horse-battery";
  });
  it("needs both the email and the code from env", async () => {
    const ok = await loginAdmin({ email: "Head@dsolve.in", code: "correct-horse-battery", ip: "10.1.1.1", userAgent: "" });
    expect(ok.ok).toBe(true);
    const bad = await loginAdmin({ email: "head@dsolve.in", code: "correct-horse-batter", ip: "10.1.1.2", userAgent: "" });
    expect(bad.ok).toBe(false);
  });
  it("is off when the code is too short", async () => {
    process.env.DSOLVE_ADMIN_CODE = "short";
    const r = await loginAdmin({ email: "head@dsolve.in", code: "short", ip: "10.1.1.3", userAgent: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(503);
  });
});

describe("credits", () => {
  it("never oversell: 10 concurrent charges against 5 credits, exactly 5 win", async () => {
    const s = await createStudent({ email: "race@x.in", credits: 5, note: "" }, "admin", "");
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => charge(s.id, 1, "solve")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    expect(results.filter((r) => r.status === "rejected" && r.reason instanceof InsufficientCreditsError)).toHaveLength(5);
    expect(await balanceOf(s.id)).toBe(0);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM credit_ledger WHERE user_id = ${s.id} AND reason = 'charge:solve'`;
    expect(n).toBe(5);
  });

  it("refunds and grants are ledgered; deductions floor at zero", async () => {
    const s = await createStudent({ email: "led@x.in", credits: 3, note: "" }, "admin", "");
    await charge(s.id, 2, "solve", "abc");
    expect(await refund(s.id, 2, "solve", "abc")).toBe(3);
    expect(await adjust(s.id, -10, "deduct", "", "admin")).toBe(0);
    const rows = await t.sql`SELECT delta, balance_after, reason FROM credit_ledger WHERE user_id = ${s.id} ORDER BY id`;
    expect(rows.map((r) => [r.delta, r.balance_after, r.reason])).toEqual([
      [3, 3, "grant:initial"],
      [-2, 1, "charge:solve"],
      [2, 3, "refund:solve"],
      [-3, 0, "deduct"],
    ]);
  });
});

describe("saved solves", () => {
  const cls = { subject: "physics", topic: "friction", questionCount: 1, questionText: "q" } as Classification;
  const sol = {
    restatement: "r",
    given: ["m = 2 kg"],
    find: "a",
    approach: "Newton's second law along the incline.",
    steps: [{ title: "t", body: "b", visual: null }],
    finalAnswer: "4.9 m/s^2",
    answerChoice: null,
    checks: ["units"],
    pitfalls: ["sign"],
    concepts: [{ name: "N2L", statement: "F = ma" }],
  } as Solution;
  const base = { source: "photo" as const, instruction: "", status: "ok" as const, classification: cls, solution: sol, tier: null, meta: null, thumb: null, costUsd: 0.01, credits: 1 };

  it("are visible only to their owner", async () => {
    const a = await createStudent({ email: "own-a@x.in", credits: 0, note: "" }, "admin", "");
    const b = await createStudent({ email: "own-b@x.in", credits: 0, note: "" }, "admin", "");
    const id = await insertSolve({ ...base, userId: a.id, tryFirst: false });
    expect((await getSolve(a.id, id))?.solution.finalAnswer).toBe("4.9 m/s^2");
    expect(await getSolve(b.id, id)).toBeNull();
    expect(await patchSolve(b.id, id, { thread: [] })).toBe(false);
    expect(await deleteSolve(b.id, id)).toBe(false);
    expect(await listSolves(b.id)).toHaveLength(0);
    expect(await patchSolve(a.id, id, { thread: [{ role: "user", content: "why?" }] })).toBe(true);
    expect((await getSolve(a.id, id))?.thread).toEqual([{ role: "user", content: "why?" }]);
  });

  it("try-first solves hide the working and answer until unlocked, but keep the hint", async () => {
    const a = await createStudent({ email: "tf@x.in", credits: 0, note: "" }, "admin", "");
    const id = await insertSolve({ ...base, userId: a.id, tryFirst: true });
    const locked = await getSolve(a.id, id);
    expect(locked?.locked).toBe(true);
    expect(locked?.solution.finalAnswer).toBe("");
    expect(locked?.solution.steps).toEqual([]);
    expect(locked?.solution.approach).toContain("Newton");
    expect(JSON.stringify(locked)).not.toContain("4.9");
    // The history list must not leak it either.
    expect(JSON.stringify(await listSolves(a.id))).not.toContain("4.9");
    await markSolve(a.id, id, { unlock: true, gaveUp: true });
    const open = await getSolve(a.id, id);
    expect(open?.locked).toBe(false);
    expect(open?.gaveUp).toBe(true);
    expect(open?.solution.finalAnswer).toBe("4.9 m/s^2");
  });
});

describe("settings", () => {
  it("admin overrides beat env and defaults, validate, and reset", async () => {
    setOverrides({});
    expect(cfgInt("DSOLVE_PRICE_SOLVE")).toBe(1);
    expect((await saveSettings({ DSOLVE_PRICE_SOLVE: "3" }, "admin")).ok).toBe(true);
    expect(cfgInt("DSOLVE_PRICE_SOLVE")).toBe(3);

    const bad = await saveSettings({ DSOLVE_MODEL_TUTOR: "acme/unpriced-1", DSOLVE_PRICE_SOLVE: "5" }, "admin");
    expect(bad.ok).toBe(false);
    // All-or-nothing: the valid half of a bad batch was not applied.
    expect(cfgInt("DSOLVE_PRICE_SOLVE")).toBe(3);

    await saveSettings({ DSOLVE_PRICE_SOLVE: "" }, "admin");
    expect(cfgInt("DSOLVE_PRICE_SOLVE")).toBe(1);
    expect(cfg("DSOLVE_MODEL_TUTOR")).toBe("google/gemini-3.8-flash");
  });
});
