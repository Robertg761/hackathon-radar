import * as Sentry from "@sentry/nextjs";
import { SENTRY_DSN, isProd } from "./lib/sentry";

Sentry.init({
  dsn: SENTRY_DSN,
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  tracesSampleRate: isProd ? 0.1 : 1.0,
});
