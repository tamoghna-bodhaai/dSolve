import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteStudent, updateStudent } from "../admin";
import { AuthError, adminSession, requireUser } from "../auth";
import { cfg, cfgInt, setOverrides } from "../config";
import { InsufficientCreditsError, adjust, balanceOf, charge, refund } from "../credits";
import { saveSettings } from "../settings";
import { deleteSolve, getSolve, insertSolve, listSolves, markSolve, patchSolve } from "../solves";
import type { Classification, Solution } from "../schemas";
import { clerkMock } from "./helpers/clerk-mock";
import { startTestDb } from "./helpers/pg";
import { makeStudent } from "./helpers/students";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
}, 30_000);
afterAll(async () => t?.stop());

beforeEach(() => {
  clerkMock.userId = null;
  clerkMock.claims = undefined;
  clerkMock.deleteFails = false;
});

/** Signs in as a Clerk user with this verified email (or none). */
function signInAs(clerkId: string, email: string | null, role: string | null = null) {
  clerkMock.identities.set(clerkId, { email, role });
  clerkMock.userId = clerkId;
}

const statusOf = (p: Promise<unknown>) =>
  p.then(
    () => 200,
    (e) => (e instanceof AuthError ? e.status : 500),
  );

describe("student sign-in (Clerk)", () => {
  it("rejects a request with no Clerk session", async () => {
    expect(await statusOf(requireUser())).toBe(401);
  });

  it("creates the student on first request with the sign-up grant, once", async () => {
    signInAs("user_new", "Asha@School.in");
    const grant = cfgInt("DSOLVE_DEFAULT_CREDITS");
    const s = await requireUser();
    expect(s.email).toBe("asha@school.in");
    expect(await balanceOf(s.userId)).toBe(grant);
    // A second request finds the row; no second grant.
    expect((await requireUser()).userId).toBe(s.userId);
    const ledger = await t.sql`SELECT delta, reason FROM credit_ledger WHERE user_id = ${s.userId}`;
    expect(ledger.map((r) => [r.delta, r.reason])).toEqual([[grant, "grant:signup"]]);
  });

  it("concurrent first requests create one row and grant once", async () => {
    signInAs("user_burst", "burst@x.in");
    const sessions = await Promise.all(Array.from({ length: 6 }, () => requireUser()));
    expect(new Set(sessions.map((s) => s.userId)).size).toBe(1);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM credit_ledger WHERE user_id = ${sessions[0].userId} AND reason = 'grant:signup'`;
    expect(n).toBe(1);
  });

  it("links an existing student with the same email instead of duplicating", async () => {
    const before = await makeStudent("old@x.in", 7);
    signInAs("user_old", "OLD@x.in");
    const s = await requireUser();
    expect(s.userId).toBe(before.id);
    expect(await balanceOf(s.userId)).toBe(7); // no sign-up grant on a link
  });

  it("refuses a Clerk user without a verified email", async () => {
    signInAs("user_unverified", null);
    expect(await statusOf(requireUser())).toBe(403);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM users WHERE clerk_id = 'user_unverified'`;
    expect(n).toBe(0);
  });

  it("pausing a student refuses them, bans them in Clerk and signs them out; re-activating undoes it", async () => {
    signInAs("user_off", "off@x.in");
    const s = await requireUser();
    await updateStudent(s.userId, { status: "disabled" }, "admin", "");
    expect(await statusOf(requireUser())).toBe(403);
    expect(clerkMock.banned.has("user_off")).toBe(true);
    expect(clerkMock.revoked).toContain("user_off");
    await updateStudent(s.userId, { status: "active" }, "admin", "");
    expect(clerkMock.banned.has("user_off")).toBe(false);
    expect(await statusOf(requireUser())).toBe(200);
  });

  it("deleting removes the Clerk user first, and keeps the row if Clerk fails", async () => {
    const st = await makeStudent("gone@x.in", 0, { clerkId: "user_gone" });
    clerkMock.deleteFails = true;
    await expect(deleteStudent(st.id, "admin", "")).rejects.toThrow(/Nothing was deleted/);
    expect(await balanceOf(st.id)).toBe(0);
    const [{ n: kept }] = await t.sql`SELECT count(*)::int AS n FROM users WHERE id = ${st.id}`;
    expect(kept).toBe(1);
    clerkMock.deleteFails = false;
    await deleteStudent(st.id, "admin", "");
    expect(clerkMock.deleted).toContain("user_gone");
    const [{ n: left }] = await t.sql`SELECT count(*)::int AS n FROM users WHERE id = ${st.id}`;
    expect(left).toBe(0);
  });
});

describe("admin (Clerk role)", () => {
  it("admits a user whose Clerk publicMetadata.role is admin", async () => {
    signInAs("user_admin", "head@dsolve.in", "admin");
    expect(await adminSession()).toMatchObject({ role: "admin", email: "head@dsolve.in", userId: null });
  });

  it("turns away a signed-in student and a signed-out visitor", async () => {
    signInAs("user_student", "kid@x.in", null);
    expect(await adminSession()).toBeNull();
    clerkMock.userId = null;
    expect(await adminSession()).toBeNull();
  });

  it("trusts a non-admin role claim in the session token without calling Clerk", async () => {
    signInAs("user_claims", "c@x.in", "admin");
    clerkMock.claims = { metadata: { role: "student" } };
    const lookups = clerkMock.identityLookups;
    expect(await adminSession()).toBeNull();
    expect(clerkMock.identityLookups).toBe(lookups);
  });
});

describe("credits", () => {
  it("never oversell: 10 concurrent charges against 5 credits, exactly 5 win", async () => {
    const s = await makeStudent("race@x.in", 5);
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => charge(s.id, 1, "solve")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    expect(results.filter((r) => r.status === "rejected" && r.reason instanceof InsufficientCreditsError)).toHaveLength(5);
    expect(await balanceOf(s.id)).toBe(0);
    const [{ n }] = await t.sql`SELECT count(*)::int AS n FROM credit_ledger WHERE user_id = ${s.id} AND reason = 'charge:solve'`;
    expect(n).toBe(5);
  });

  it("refunds and grants are ledgered; deductions floor at zero", async () => {
    const s = await makeStudent("led@x.in", 3);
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
    const a = await makeStudent("own-a@x.in");
    const b = await makeStudent("own-b@x.in");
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
    const a = await makeStudent("tf@x.in");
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
