import { afterAll, beforeAll, expect, it } from "vitest";
import { listAllSolves, listAudit, listStudents, listUsage, overview, solveDetail, studentDetail, updateStudent } from "../admin";
import { insertSolve } from "../solves";
import { logUsage } from "../usage";
import type { Classification, Solution } from "../schemas";
import { startTestDb } from "./helpers/pg";
import { makeStudent } from "./helpers/students";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
}, 30_000);
afterAll(async () => t?.stop());

it("every monitoring query runs and adds up", async () => {
  const s = await makeStudent("mon@x.in", 10, { note: "11-B", actor: "head@x.in" });
  const id = await insertSolve({
    userId: s.id,
    source: "photo",
    instruction: "only Q2",
    tryFirst: true,
    status: "ok",
    classification: { subject: "physics", topic: "optics", questionType: "numerical" } as Classification,
    solution: { finalAnswer: "20 cm" } as Solution,
    tier: "fast",
    meta: null,
    thumb: null,
    costUsd: 0.012,
    credits: 1,
  });
  const call = { role: "solver" as const, model: "google/gemini-3.8-flash", ms: 9000, cost: 0.012, estimated: false };
  await logUsage({ userId: s.id, kind: "solve", solveId: id, credits: 1, costUsd: 0.012, calls: [call], ms: 9100, status: "ok" });
  await logUsage({ userId: s.id, kind: "tutor", solveId: id, credits: 0, costUsd: 0.002, calls: [], ms: 4000, status: "failed", error: "boom" });
  await t.sql`INSERT INTO attempts (solve_id, user_id, verdict, credits) VALUES (${id}, ${s.id}, 'correct', 1)`;

  const o = await overview();
  expect(o.totals.requests_24h).toBe(2);
  expect(o.totals.failed_24h).toBe(1);
  expect(o.totals.spend_24h).toBeCloseTo(0.014);
  expect(o.byModel[0]).toMatchObject({ model: "google/gemini-3.8-flash", role: "solver", calls: 1 });
  expect(o.latency.find((l) => l.kind === "solve")?.p50).toBe(9100);
  expect(o.errors[0]).toMatchObject({ kind: "tutor", error: "boom", email: "mon@x.in" });
  expect(o.tryFirst).toMatchObject({ try_first: 1, attempted: 1, first_try_correct: 1 });
  expect(o.daily).toHaveLength(1);

  expect((await listStudents("11-b"))[0]).toMatchObject({ email: "mon@x.in", solves: 1 });
  expect(await listUsage({ status: "failed" })).toHaveLength(1);
  expect(await listUsage({ email: "MON" })).toHaveLength(2);
  expect((await listAllSolves({ subject: "physics" }))[0]).toMatchObject({ id, topic: "optics", attempts: 1, email: "mon@x.in" });
  expect(await listAllSolves({ userId: s.id })).toHaveLength(1);
  const d = await solveDetail(id);
  expect(d?.solve.instruction).toBe("only Q2");
  expect(d?.usage).toHaveLength(2);
  const sd = await studentDetail(s.id);
  expect(sd?.ledger[0]).toMatchObject({ delta: 10, reason: "grant:initial", actor: "head@x.in" });
  expect(sd?.sessions.n).toBe(0); // not linked to Clerk: no live sessions to count
  await updateStudent(s.id, { creditDelta: 5, reason: "top-up" }, "head@x.in", "1.2.3.4");
  expect((await listAudit())[0]).toMatchObject({ action: "student.credits", target: "mon@x.in", actor: "head@x.in" });
});
