// Sentry's DSN is public by design; env var wins so it can be rotated.
export const SENTRY_DSN =
  process.env.NEXT_PUBLIC_SENTRY_DSN ||
  "https://d291d1742438062d4c31909984d8f211@o4512603730280448.ingest.us.sentry.io/4512603739914240";

export const isProd = process.env.NODE_ENV === "production";
