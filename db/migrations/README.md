# Migrations

Plain SQL, applied in filename order by `scripts/migrate.ts` (`npm run db:migrate`).
On Railway it runs as the **pre-deploy command**: if it fails, the new release
never goes live and the previous one keeps serving. App deploys never touch the
Postgres service or its volume.

## Rules

1. **Append-only.** Never edit, rename or delete a file that has been applied
   anywhere (staging counts). The runner stores a sha256 per file and refuses to
   run if an applied file changed. Fix mistakes with a new file.
2. **Name it `NNN_short_name.sql`**, the next number after the highest one.
3. **Expand, then contract.** During a deploy the *old* code is still serving
   while the *new* schema is in place, and a rollback runs old code against the
   new schema. So every migration must work with the code that is live now:
   - Add columns as nullable or with a default. Add tables freely.
   - Rename = add the new column, ship code that writes both and reads the new one,
     backfill, then drop the old column in a **later** release.
   - Drop a column or table only once no deployed version reads it.
4. **No `DROP` / `TRUNCATE` / destructive `UPDATE` on data tables** without a fresh
   manual backup (Railway → Postgres → Backups → "Create backup") taken just before
   promoting to production. Say so in the PR description.
5. **Keep it quick.** Each file runs in one transaction with `lock_timeout = 5s`
   and `statement_timeout = 60s`. A long backfill belongs in a script run
   separately, in batches, not in a migration.
6. **Test it twice.** CI applies every migration to an empty Postgres, then runs
   again to prove the second run is a no-op. Locally:
   `npm run db:dev` (or `docker compose up -d`), then `npm run db:migrate` twice.

## Concurrency

The runner holds a Postgres advisory lock for its whole run, so two deploys
(or a deploy and a developer) cannot migrate the same database at once.
