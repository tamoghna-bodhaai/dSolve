/**
 * Applies db/migrations/*.sql in filename order, once each.
 *
 *   npm run db:migrate
 *
 * Runs as Railway's pre-deploy command, so a failure here aborts the release
 * and the previous version keeps serving. Rules for writing migrations are in
 * db/migrations/README.md — the short version: append-only, expand before
 * contract.
 *
 * Safety rails:
 * - A session advisory lock, so two deploys (or a deploy and a developer)
 *   never migrate the same database at once. Everything runs on one reserved
 *   connection, because a session lock taken on one pooled connection and
 *   released on another would leak.
 * - A sha256 checksum per applied file. Editing a migration that already ran
 *   somewhere is an error, not a silent divergence between databases.
 * - lock_timeout / statement_timeout per migration, so one stuck on a busy
 *   table fails the deploy instead of freezing production behind it.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Sql, db } from "../lib/db";

/** Arbitrary constant: "dSolve migrations" for pg_advisory_lock. */
const LOCK_KEY = 4_357_001;

export class MigrationChecksumError extends Error {
  constructor(readonly file: string) {
    super(
      `${file} was changed after it was applied. Applied migrations are append-only: ` +
        `revert the edit and put the change in a new migration file.`,
    );
    this.name = "MigrationChecksumError";
  }
}

const checksum = (body: string) => createHash("sha256").update(body).digest("hex");

export async function migrate(sql: Sql, dir = join(process.cwd(), "db/migrations"), log = console.log) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const conn = await sql.reserve();
  try {
    await conn`SELECT pg_advisory_lock(${LOCK_KEY})`;
    try {
      await conn`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
      // Databases migrated before checksums existed get the column empty;
      // their first run below records the checksum instead of comparing.
      await conn`ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum text`;

      const applied = new Map(
        (await conn<{ name: string; checksum: string | null }[]>`SELECT name, checksum FROM schema_migrations`).map((r) => [
          r.name,
          r.checksum,
        ]),
      );

      let ran = 0;
      for (const f of files) {
        const body = readFileSync(join(dir, f), "utf8");
        const sum = checksum(body);

        if (applied.has(f)) {
          const stored = applied.get(f);
          if (stored == null) await conn`UPDATE schema_migrations SET checksum = ${sum} WHERE name = ${f}`;
          else if (stored !== sum) throw new MigrationChecksumError(f);
          continue;
        }

        // Explicit BEGIN/COMMIT: a reserved connection has no .begin(), and the
        // transaction must stay on the connection that holds the lock.
        await conn`BEGIN`;
        try {
          await conn`SET LOCAL lock_timeout = '5s'`;
          await conn`SET LOCAL statement_timeout = '60s'`;
          await conn.unsafe(body);
          await conn`INSERT INTO schema_migrations (name, checksum) VALUES (${f}, ${sum})`;
          await conn`COMMIT`;
        } catch (e) {
          await conn`ROLLBACK`.catch(() => {});
          throw e;
        }
        log(`applied ${f}`);
        ran++;
      }
      log(`schema up to date (${files.length} migrations, ${ran} applied now)`);
    } finally {
      await conn`SELECT pg_advisory_unlock(${LOCK_KEY})`.catch(() => {});
    }
  } finally {
    conn.release();
  }
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const sql = db();
  migrate(sql)
    .then(() => sql.end())
    .catch(async (e) => {
      console.error(e instanceof Error ? e.message : e);
      await sql.end();
      process.exit(1);
    });
}
