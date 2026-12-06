/**
 * Applies db/migrations/*.sql in filename order, once each.
 *
 *   npm run db:migrate
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Sql, db } from "../lib/db";

export async function migrate(sql: Sql, dir = join(process.cwd(), "db/migrations"), log = console.log) {
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
  const done = new Set((await sql<{ name: string }[]>`SELECT name FROM schema_migrations`).map((r) => r.name));
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    if (done.has(f)) continue;
    const body = readFileSync(join(dir, f), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`INSERT INTO schema_migrations (name) VALUES (${f})`;
    });
    log(`applied ${f}`);
  }
  log(`schema up to date (${files.length} migrations)`);
}

if (process.argv[1]?.endsWith("migrate.ts")) {
  const sql = db();
  migrate(sql)
    .then(() => sql.end())
    .catch(async (e) => {
      console.error(e);
      await sql.end();
      process.exit(1);
    });
}
