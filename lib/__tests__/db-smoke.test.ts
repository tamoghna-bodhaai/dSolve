import { afterAll, beforeAll, expect, it } from "vitest";
import { startTestDb } from "./helpers/pg";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
}, 30_000);
afterAll(async () => t?.stop());

it("migrates and round-trips", async () => {
  const [u] = await t.sql`INSERT INTO users (email, code_hash) VALUES ('a@b.c', 'x') RETURNING id, credits`;
  expect(u.credits).toBe(0);
  const [{ n }] = await t.sql`SELECT count(*) AS n FROM users`;
  expect(n).toBe(1);
});
