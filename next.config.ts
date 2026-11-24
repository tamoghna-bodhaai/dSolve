import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    // Pin the workspace root. Without it Turbopack walks up, finds the stray
    // package-lock.json in the home directory, and warns on every build.
    root: __dirname,
    // Tailwind v4 compiles through this loader under Turbopack. Without the
    // rule, `@theme` is passed through untouched and no utility classes are
    // generated at all — the build still succeeds, silently unstyled.
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
