import * as Sentry from "@sentry/nextjs";
import { SENTRY_DSN, isProd } from "./lib/sentry";

Sentry.init({
  dsn: SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
  tracesSampleRate: isProd ? 0.1 : 1.0,
  // Record a replay only when an error happens, to stay inside the free quota.
  integrations: [Sentry.replayIntegration()],
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
