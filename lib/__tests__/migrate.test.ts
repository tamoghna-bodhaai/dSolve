import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { MigrationChecksumError, migrate } from "../../scripts/migrate";
import { startTestDb } from "./helpers/pg";

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb(); // already ran the real migrations once
}, 30_000);
afterAll(async () => t?.stop());

const quiet = () => {};

it("is a no-op the second time and records checksums", async () => {
  const lines: string[] = [];
  await migrate(t.sql, undefined, (l: string) => lines.push(l));
  expect(lines.filter((l) => l.startsWith("applied"))).toEqual([]);
  const rows = await t.sql<{ checksum: string | null }[]>`SELECT checksum FROM schema_migrations`;
  expect(rows.length).toBeGreaterThan(0);
  for (const r of rows) expect(r.checksum).toMatch(/^[0-9a-f]{64}$/);
});

it("refuses an applied migration whose file changed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dsolve-mig-"));
  writeFileSync(join(dir, "900_probe.sql"), "CREATE TABLE probe_a (id int);");
  await migrate(t.sql, dir, quiet);
  writeFileSync(join(dir, "900_probe.sql"), "CREATE TABLE probe_a (id int, extra text);");
  await expect(migrate(t.sql, dir, quiet)).rejects.toBeInstanceOf(MigrationChecksumError);
});

it("backfills the checksum on databases migrated before checksums existed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dsolve-mig-"));
  writeFileSync(join(dir, "901_legacy.sql"), "CREATE TABLE probe_b (id int);");
  await migrate(t.sql, dir, quiet);
  await t.sql`UPDATE schema_migrations SET checksum = NULL WHERE name = '901_legacy.sql'`;
  await migrate(t.sql, dir, quiet);
  const [r] = await t.sql<{ checksum: string | null }[]>`SELECT checksum FROM schema_migrations WHERE name = '901_legacy.sql'`;
  expect(r.checksum).toMatch(/^[0-9a-f]{64}$/);
});

it("rolls back a failing migration entirely and releases the lock", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dsolve-mig-"));
  writeFileSync(join(dir, "902_bad.sql"), "CREATE TABLE probe_c (id int); SELECT nope_not_a_function();");
  await expect(migrate(t.sql, dir, quiet)).rejects.toThrow();
  const [{ n }] = await t.sql<{ n: number }[]>`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_name = 'probe_c'`;
  expect(n).toBe(0);
  // The lock was released: a fixed file migrates fine.
  writeFileSync(join(dir, "902_bad.sql"), "CREATE TABLE probe_c (id int);");
  await migrate(t.sql, dir, quiet);
});
