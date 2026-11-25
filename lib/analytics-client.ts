import posthog from "posthog-js";

/**
 * Browser analytics (PostHog), initialised in instrumentation-client.ts.
 * Every helper is a no-op when NEXT_PUBLIC_POSTHOG_KEY is unset or the SDK
 * hasn't loaded, so callers never need to check.
 *
 * Same privacy rule as the server (lib/analytics.ts): choices and counts,
 * never question text or images.
 */

const on = () => typeof window !== "undefined" && posthog.__loaded;

export type ClientEvent = "capture_started" | "practice_requested" | "try_first_toggled";

export function trackClient(event: ClientEvent, properties: Record<string, unknown> = {}) {
  if (on()) posthog.capture(event, properties);
}

/** Ties this browser to the local users.id, the same id the server uses. */
export function identifyUser(id: string, email: string) {
  if (on() && posthog.get_distinct_id() !== id) posthog.identify(id, { email });
}

/** On sign-out, so the next person on this device starts anonymous. */
export function resetAnalytics() {
  if (on()) posthog.reset();
}
