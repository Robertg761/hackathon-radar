"use node";
// Sentry partner integration for the Convex backend. Scraper and memory
// failures happen in Convex actions, not in the browser, so they are
// reported from here. Used only from "use node" actions.

import * as Sentry from "@sentry/node";

// Public DSN (safe to commit); SENTRY_DSN on the Convex deployment overrides it.
const DSN =
  process.env.SENTRY_DSN ||
  "https://d291d1742438062d4c31909984d8f211@o4512603730280448.ingest.us.sentry.io/4512603739914240";

let ready = false;

function init() {
  if (ready) return;
  Sentry.init({
    dsn: DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? "convex",
    tracesSampleRate: 0,
    defaultIntegrations: false,
  });
  ready = true;
}

/** Report a backend error with context, and wait for it to send. */
export async function reportError(
  error: unknown,
  context: { area: "scrape" | "enrich" | "memory" | "alerts"; [key: string]: unknown },
) {
  try {
    init();
    Sentry.withScope((scope) => {
      scope.setTag("area", context.area);
      scope.setTag("runtime", "convex");
      scope.setContext("details", context);
      Sentry.captureException(error);
    });
    // Convex actions can freeze right after returning, so flush now.
    await Sentry.flush(2000);
  } catch {
    // Never let error reporting break the scraper.
  }
}
