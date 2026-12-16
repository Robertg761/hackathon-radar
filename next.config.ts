import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // `npm run dev:mock` swaps in sample data so the UI runs without a backend.
    ...(process.env.MOCK_CONVEX
      ? { resolveAlias: { "convex/react": "./dev/mock-convex.tsx" } }
      : {}),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG ?? "hackathon-radar",
  project: process.env.SENTRY_PROJECT ?? "hackathon-radar",
  // Source maps upload only when SENTRY_AUTH_TOKEN is set (Vercel builds).
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  silent: !process.env.CI,
});
