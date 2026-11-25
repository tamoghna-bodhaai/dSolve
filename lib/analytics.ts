import { PostHog } from "posthog-node";

/**
 * Server-side product analytics (PostHog). Off unless NEXT_PUBLIC_POSTHOG_KEY
 * is set, so local dev and tests send nothing.
 *
 * The distinct id is always the local users.id — the same id the browser
 * passes to posthog.identify — so server and client events land on one person.
 *
 * Privacy rule: events carry counts, costs, models, tiers and outcomes. Never
 * question text, solutions, images, or error messages that might quote them.
 *
 * flushAt 1: each event is sent as it happens. Volume is one event per billable
 * request, and it means nothing is sitting in a buffer when Railway stops the
 * old instance during a deploy.
 */

const g = globalThis as unknown as { __dsolvePosthog?: PostHog | null };

function client(): PostHog | null {
  if (g.__dsolvePosthog !== undefined) return g.__dsolvePosthog;
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  g.__dsolvePosthog = key
    ? new PostHog(key, {
        host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com",
        flushAt: 1,
        flushInterval: 0,
      })
    : null;
  return g.__dsolvePosthog;
}

export type ServerEvent =
  | "signed_up"
  | "credits_granted"
  | `${"solve" | "tutor" | "practice" | "attempt"}_${"ok" | "failed" | "refused"}`;

/** Fire-and-forget. Analytics must never slow down or break a request. */
export function track(userId: string | null | undefined, event: ServerEvent, properties: Record<string, unknown> = {}) {
  if (!userId) return;
  try {
    client()?.capture({ distinctId: userId, event, properties: { ...properties, source: "server" } });
  } catch (err) {
    console.error("[analytics] capture failed", err);
  }
}

/** Test seam. */
export function setAnalyticsClient(c: PostHog | null | undefined) {
  g.__dsolvePosthog = c;
}
