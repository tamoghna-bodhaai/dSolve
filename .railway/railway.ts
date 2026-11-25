/**
 * Railway infrastructure as code (replaces railway.json, which Railway stops
 * reading on 2026-12-01). Not read during deploys — apply changes with
 *
 *   railway login && railway link
 *   railway config plan      # preview
 *   railway config apply     # per environment
 *
 * or via the railwayapp/config GitHub Action on merge.
 *
 * Two environments, `staging` and `production`, each with its own Postgres
 * service and volume. App deploys never touch the database service.
 *
 * Set in the dashboard (not expressible here yet):
 *   - Deploy → Draining seconds: 180  (solve streams run for minutes; SIGTERM
 *     gives the old instance this long to finish them)
 *   - Deploy → Restart policy: On failure, 5 retries
 *   - Postgres → Backups: daily (keep 7) + weekly (keep 4)
 */
import { defineRailway, postgres, preserve, project, service } from "railway/iac";

// Per-environment differences go through the context: defineRailway((ctx) =>
// …ctx.environment === "production"…). None are needed yet.
export default defineRailway(() => {
  const db = postgres("postgres");

  const web = service("web", {
    build: "npm run build",
    start: "npm start",
    // Fails → the release is aborted and the previous version keeps serving.
    preDeploy: "npm run db:migrate",
    healthcheck: "/api/health",
    healthcheckTimeout: 120,
    // One instance until rate limits and the "live" view move to Redis
    // (lib/ratelimit.ts, lib/inflight.ts are per process).
    replicas: 1,
    env: {
      DATABASE_URL: db.env.DATABASE_URL,
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      // Values live only in the Railway dashboard; preserve() keeps them
      // untouched when this file is applied.
      APP_URL: preserve(),
      OPENROUTER_API_KEY: preserve(),
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: preserve(),
      CLERK_SECRET_KEY: preserve(),
      CLERK_WEBHOOK_SIGNING_SECRET: preserve(),
      NEXT_PUBLIC_CLERK_SIGN_IN_URL: "/sign-in",
      NEXT_PUBLIC_CLERK_SIGN_UP_URL: "/sign-up",
      NEXT_PUBLIC_POSTHOG_KEY: preserve(),
      NEXT_PUBLIC_POSTHOG_HOST: preserve(),
      NEXT_PUBLIC_POSTHOG_UI_HOST: preserve(),
    },
  });

  return project("dsolve", { resources: [db, web] });
});
