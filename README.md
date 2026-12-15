# Hackathon Radar

Hackathon Radar finds hackathons that fit you and shows new matches live. It scrapes hackathon listings, turns each one into a clean record, scores it against your preferences, explains the score, and learns your taste from what you like, enter, and dismiss.

Built for [Build Break](https://buildbreak.sh) by a self-taught developer.

**Live app:** https://hackathon-radar-six.vercel.app

## What it does

- **Scrapes listings** from Devpost with [Firecrawl](https://firecrawl.dev). Firecrawl's JSON extraction turns each listing card into structured data. The best candidates then get a second read of their rules page for eligibility, platform lock-in, stack cost, and team rules. More sources (MLH, Luma, and others) plug in as one file each.
- **Normalizes and dedupes.** Each hackathon becomes one record with its organizer, dates, deadline, prizes (with an estimated USD total), required platform, team rules, eligibility, online or in person, and source links. The same hackathon found on several sites merges into one.
- **Scores and explains.** It ranks by fit: open-ended (no sponsor-platform lock-in), a free stack, online, eligible from Canada, bigger prizes, and enough runway before the deadline. Every point comes with a reason you can expand on the card.
- **Updates live.** Convex cron jobs run the scrapes, and the UI uses Convex live queries, so new matches appear without a refresh and are flagged as **new since you last looked**.
- **Learns your taste.** Every like, dismissal (with an optional reason), and "entered" mark is stored in [Supermemory](https://supermemory.ai). Similar memories boost or lower the score of new listings, and a panel shows what it has learned.
- **Reports errors.** Sentry captures browser and server errors in the Next.js app, plus Firecrawl and Supermemory failures inside Convex actions, tagged by area.
- **Per-listing actions.** Like, dismiss with a reason, mark entered, open the source, and a live countdown to the deadline.

## Stack

| Part | Used for | Where |
|---|---|---|
| [Convex](https://convex.dev) | Database, live queries, crons, actions | `convex/` |
| [Firecrawl](https://firecrawl.dev) | Scraping and structured extraction | `convex/integrations/firecrawl.ts`, `convex/scrape.ts`, `convex/sources/` |
| [Supermemory](https://supermemory.ai) | Taste memory and learned profile | `convex/integrations/supermemory.ts`, `convex/memory.ts` |
| [Sentry](https://sentry.io) | Error tracking in the browser, on the server, and in Convex scraper and memory actions | `instrumentation-client.ts`, `instrumentation.ts`, `sentry.*.config.ts`, `next.config.ts`, `convex/integrations/sentry.ts` |
| Next.js + Tailwind | UI | `app/` |
| Vercel | Hosting | `vercel.json` |

Each partner lives in its own file under `convex/integrations/`, so adding one is a self-contained change.

## Staying on free tiers

The Firecrawl free plan gives 1,000 credits a month, and JSON extraction costs 5 credits a page. Radar keeps a credit ledger in Convex (`creditLedger`), stops at a monthly budget (900 by default), and gives each listing page its own refresh interval. It reserves credits so detail-page reads never starve the listing scrapes, and it reuses Firecrawl's cache for pages read in the last hour. Credit use shows in the Scraper panel.

## Run it locally

```bash
npm install
npx convex dev            # creates a dev deployment and writes .env.local
npx convex env set FIRECRAWL_API_KEY fc-...
npx convex env set SUPERMEMORY_API_KEY sm_...
npm run dev               # http://localhost:3000
```

Start a scrape without waiting for the cron:

```bash
npx convex run scrape:scrapeSource '{"source":"devpost"}'
```

Tests and type checks:

```bash
npm test
npm run typecheck
```

## Deploy

1. Import the repository into Vercel. `vercel.json` sets the build command to `npx convex deploy --cmd 'npm run build'`.
2. In Vercel, add `CONVEX_DEPLOY_KEY` (a production deploy key from the Convex dashboard).
3. In the Convex dashboard for the production deployment, set `FIRECRAWL_API_KEY` and `SUPERMEMORY_API_KEY`.

Every push to `main` then deploys both the Convex backend and the site.

To make the public site read-only for visitors, set `OWNER_KEY` on the Convex deployment (`npx convex env set OWNER_KEY <any long random string>`), then open the site once as `https://<site>/?key=<that string>`. The browser remembers it. Everyone else can browse, but can't like, dismiss, change preferences or start scans.

Optional: set `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN` in Vercel for Sentry with source maps. A read-only health check is served at `https://<deployment>.convex.site/status`.

## Adding a source

Create `convex/sources/<site>.ts` that exports a `SourceDefinition` (listing URLs, a JSON schema, and a `parse` function), then add it to `convex/sources/index.ts`. Dedupe, scoring, enrichment, and the UI pick it up automatically.
