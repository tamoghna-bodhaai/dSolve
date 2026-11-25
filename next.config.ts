import type { NextConfig } from "next";

/*
 * Baseline security headers. A full Content-Security-Policy waits until the
 * Clerk and PostHog origins are wired in — both need allow-listing, and a CSP
 * that is wrong breaks sign-in silently.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // The capture screen photographs questions; nothing else needs a device.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

/*
 * PostHog through our own domain (/ingest), so ad-blockers don't drop events.
 * NEXT_PUBLIC_POSTHOG_HOST picks the region: https://us.i.posthog.com (default)
 * or https://eu.i.posthog.com. Read at build time.
 */
const posthogHost = (process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/$/, "");
const posthogAssets = posthogHost.replace(/^https:\/\/(us|eu)\.i\./, "https://$1-assets.i.");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // PostHog's API paths end in "/"; a trailing-slash redirect would break them.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      { source: "/ingest/static/:path*", destination: `${posthogAssets}/static/:path*` },
      { source: "/ingest/:path*", destination: `${posthogHost}/:path*` },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  turbopack: {
    // Pin the workspace root. Without it Turbopack walks up, finds the stray
    // package-lock.json in the home directory, and warns on every build.
    root: __dirname,
    // Tailwind v4 compiles through this loader under Turbopack. Without the
    // rule, `@theme` is passed through untouched and no utility classes are
    // generated at all — the build still succeeds, silently unstyled.
    rules: {
      "globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
