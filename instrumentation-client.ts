import posthog from "posthog-js";

/*
 * Product analytics, started before the app becomes interactive. Off unless
 * NEXT_PUBLIC_POSTHOG_KEY is set (local dev and CI send nothing).
 *
 * Events go to /ingest on our own domain, which next.config.ts rewrites to
 * PostHog, so ad-blockers don't silently drop them.
 */
const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;

if (key) {
  try {
    posthog.init(key, {
      api_host: "/ingest",
      ui_host: process.env.NEXT_PUBLIC_POSTHOG_UI_HOST || "https://us.posthog.com",
      // Pinned, so an SDK upgrade can't quietly change what is captured.
      defaults: "2026-08-30",
      // Anonymous visitors to the landing page don't become person profiles
      // until they sign in and are identified.
      person_profiles: "identified_only",
      capture_exceptions: true,
      session_recording: {
        maskAllInputs: true,
        // Students photograph handwritten work and questions: never record
        // images or canvases (diagrams, the photo editor).
        blockSelector: "img, canvas, video",
      },
      // The admin panel shows every student's data: send nothing from it.
      before_send: (event) => (window.location.pathname.startsWith("/admin") ? null : event),
    });
  } catch (err) {
    console.error("[analytics] init failed", err);
  }
}
