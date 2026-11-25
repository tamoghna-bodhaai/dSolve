# Deploying dSolve (Railway)

## Shape

The Railway-generated domain `https://dsolve-production.up.railway.app` serves
the preview. Use Clerk development keys there. Clerk caps development instances
at 100 users and requires a domain you own with DNS access for a production
instance. PostHog's free plan includes one project. Leave analytics unset in
other environments while using that project for the preview.

Configure the dSolve service with `APP_URL` set to its public HTTPS URL and
`DATABASE_URL` set to the Railway Postgres service reference. Copy the
`OPENROUTER_API_KEY` from `.env.local`. Set the Clerk development key pair,
`CLERK_WEBHOOK_SIGNING_SECRET` for `/api/webhooks/clerk`, and the PostHog project
token in `NEXT_PUBLIC_POSTHOG_KEY` before building. The webhook subscribes to
`user.created`, `user.updated`, and `user.deleted`.

When a custom domain is available, use the following branch and environment
layout for staging and production promotion.

| Railway environment | Deploys from | Database |
|---|---|---|
| `staging` | `main` (auto) | its own Postgres service + volume |
| `production` | `production` branch (auto, "Wait for CI" on) | its own Postgres service + volume |

Promote = fast-forward `production` to a `main` commit that is green on staging:

```sh
git fetch && git push origin origin/main:production
```

Infrastructure lives in `.railway/railway.ts` (Railway IaC — `railway.json` is
no longer read after 2026-12-01). It is **not** read on deploy; apply it with the
CLI (`railway config plan` / `railway config apply`) or the `railwayapp/config`
GitHub Action.

## What a deploy does

1. Build (`npm run build`).
2. **Pre-deploy: `npm run db:migrate`** against that environment's database.
   A failing migration aborts the release; the previous version keeps serving.
3. Start the new instance; it gets traffic only once `GET /api/health` answers 200
   (the check runs `SELECT 1`).
4. The old instance receives SIGTERM and has **180 s** (draining seconds) to finish
   in-flight solve streams.

App deploys never touch the Postgres service or its volume. Migration rules
(append-only, expand → contract) are in `db/migrations/README.md`.

## Rollback

Railway → web service → Deployments → previous deployment → **Redeploy**. Safe
because every migration is backward compatible with the release before it.
Schema is never rolled back by hand; fix forward with a new migration.

## Backups

- **Railway volume backups** on each Postgres service: daily (keep 7) and weekly
  (keep 4). Take a manual one before promoting any migration that drops or
  rewrites data.
- **Off-platform copy (recommended before launch):** a Railway cron service that
  nightly runs `pg_dump --format=custom "$DATABASE_URL"` and uploads to an
  S3-compatible bucket (Cloudflare R2 / Backblaze B2) with 30-day retention.

### Restore drill (do once before launch, then quarterly)

```sh
createdb dsolve_restore_test
pg_restore --no-owner --dbname=dsolve_restore_test backup.dump
DATABASE_URL=postgres://…/dsolve_restore_test npm run db:migrate   # must be a no-op or apply only newer files
```

Then boot the app against it and open one saved solve.

## One-time setup checklist

- [ ] Railway project with `staging` and `production` environments, GitHub repo connected.
- [ ] `railway config apply` in each environment.
- [ ] Dashboard: draining seconds 180, restart on failure, Postgres backups on.
- [ ] Service variables for OpenRouter, Railway Postgres, Clerk, and PostHog as described above.
- [ ] Custom domain and Clerk production instance when promoting beyond the preview.
- [ ] GitHub: branch protection on `main` and `production` requiring the **CI** workflow.
- [ ] Uptime monitor on `https://<domain>/api/health`.
- [ ] Spend limit set on the OpenRouter key.

## Scaling note

Keep `replicas: 1` until rate limiting and the admin "live" view move to Redis:
`lib/ratelimit.ts` and `lib/inflight.ts` are per process.
