# Hackathon Radar

[![CI](https://github.com/Robertg761/hackathon-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/Robertg761/hackathon-radar/actions/workflows/ci.yml)

**Stop scrolling hackathon lists. Hackathon Radar finds the ones that fit you, explains why, and shows new matches live.**

**Try it:** https://hackathon-radar-six.vercel.app (no login)

Built for [Build Break](https://buildbreak.sh) by a self-taught developer.

![Hackathon Radar: a live radar scope plots every open hackathon by fit and time left](docs/hero.jpg)

<table><tr>
<td width="68%"><img src="docs/screenshot.jpg" alt="Match cards: fit score, plain-language verdict, prize, close date, time left and actions" /></td>
<td width="32%"><img src="docs/mobile.jpg" alt="The radar on a phone" /></td>
</tr></table>

<sub>Rendered with <code>npm run dev:mock</code>, which uses real listings the radar found, scored with the default preferences.</sub>

## The 30-second tour

0. **Pick three.** A first-time visitor is asked to pick 3 hackathons they would actually enter, from a varied handful. Each pick is a real like, and within moments the list re-ranks around them and says which matches moved.

   ![First visit: pick 3 hackathons you'd actually enter](docs/picker.jpg)

0. **Read the radar.** Every open match is a blip: the closer to the center, the better the fit; clockwise means more time before the deadline. It behaves like a real scope: a blip is painted as the beam crosses it and fades until the next pass, a new arrival appears when the beam first finds it, and clicking one jumps to its card.

1. **Open the site.** Listings from Devpost, MLH, Luma, Devfolio, DoraHacks and lablab.ai have already been scraped by [Firecrawl](https://firecrawl.dev), cleaned into one record, deduped across sites, and ranked for fit.
2. **Read the verdict** on any card ("Great fit: online, $25k in prizes, open to your country. But must build on X."), then tap **Why this score**. Every point is explained: online (+25), open to your country (+15), locked to a sponsor's platform (−35), $25k in prizes (+24), 18 days to build (+10).
   Each card separates Radar's country estimate from any exact organizer excerpt found in the scraped detail page. Follow the source link for the complete rules. Listings without stored evidence say so; ranking and scraping frequency are unchanged.

3. **Like one, or dismiss one with a reason** ("Locked to a sponsor platform"). [Supermemory](https://supermemory.ai) stores it in *your own* memory space. The card shows "Learning" straight away. When the new scores land, usually within a minute, the page shows which matches moved and by how much ("+8 from your likes"), each card says why ("Similar to one you liked"), and "What Radar has learned" updates on its own. Undo takes the memory back out.
4. **Leave it open.** [Convex](https://convex.dev) crons keep scraping, and live queries push new matches onto the page with a **New** badge. No refresh needed.

| Partner | What it does in Radar (real calls, not just installed) |
|---|---|
| **Convex** | The whole backend: schema, live queries, mutations, Node actions, crons, scheduled functions, HTTP action |
| **Firecrawl** | Scrapes listing pages and rules pages with JSON-schema extraction, inside a monthly credit budget |
| **Supermemory** | One memory space per visitor. Remembers reactions with reasons, searches them to re-rank, and reads the learned profile |
| **Sentry** | Error tracking in the browser, server and edge, plus scraper and memory failures inside Convex actions |

## What it does

- **Scrapes listings** from Devpost, MLH, Luma, Devfolio, DoraHacks and lablab.ai with Firecrawl. Firecrawl's JSON extraction turns each listing card into structured data. The best candidates then get a second read of their rules page for eligibility, platform lock-in, stack cost, and team rules. More sources plug in as one file each.
- **Normalizes and dedupes.** Each hackathon becomes one record with its organizer, dates, deadline, prizes (with an estimated USD total), required platform, team rules, eligibility, online or in person, and source links. The same hackathon found on several sites merges into one.
- **Scores and explains.** It ranks by fit: open-ended (no sponsor-platform lock-in), a free stack, online, open to your country, bigger prizes, and enough runway before the deadline. Every point comes with a reason you can expand on the card.
- **Updates live.** Convex cron jobs run the scrapes, and the UI uses Convex live queries, so new matches appear without a refresh and are flagged as **new since you last looked**.
- **Learns your taste.** Every like, dismissal (with an optional reason), and "entered" mark is stored in [Supermemory](https://supermemory.ai). Similar memories boost or lower the score of new listings, and a panel shows what it has learned.
- **Personal for every visitor, no login.** Each browser gets an anonymous id. Your likes, dismissals, entered list, preferences, rankings and "new" marker are yours alone, and you get your own Supermemory space, so the radar learns your taste rather than everyone's. Scraped listings are shared.
- **Reports errors.** Sentry captures browser and server errors in the Next.js app, plus Firecrawl and Supermemory failures inside Convex actions, tagged by area.
- **Per-listing actions.** Like, dismiss with a reason, mark entered, open the source, and a live countdown to the deadline.
- **Alerts.** Opt in to browser notifications for new great fits while the tab is open, or to a daily email digest (sent with [Resend](https://resend.com)) of new great fits ranked your way, with one-click unsubscribe. Subscribing sends a welcome email with your current great fits right away.
- **Deadline calendar.** Add any deadline to your calendar from its card, or subscribe to a private feed (Google, Apple or Outlook) of everything you've liked or entered, with a reminder a day before. The feed is a Convex HTTP route, so it updates on its own.
- **Works from your country.** Pick your country (it starts from your browser's time zone) and every listing's eligibility rules are checked for it: allowed and excluded regions, "US only", "EU residents", worldwide and so on. For Canada, a Quebec exclusion shows a province caveat. The “Open to Canada” filter still only shows confirmed estimates.
- **Watch a scan happen.** Press **Scan now** and each source reports in live ("Devpost: 24 found, 2 new"). If the data is already fresh, it says so instead of spending scrape credits.
- **Shows its work when the order changes.** Change a preference, your country or the sort order and each card glides to its new rank, with a brief "+25" or "−40" on the score ring for cards a preference moved. A burst of reactions costs one taste refresh, not one each, to stay inside Supermemory's free tier.
- **Looks right when shared.** Links unfurl with a preview image in the radar style, drawn at build time, and the site icon is the radar mark.
- **Find things fast.** A first-visit walkthrough, a stats strip, search, and quick filters (online, open to your country, $1k+ prizes, 7+ days left).

## How it works

```
 Convex cron (every 4h)
   └─ scrape.tick  ──► Firecrawl /scrape (JSON schema) ──► sources/*.parse ──► hackathons.upsertListings
                                                                   (dedupe by normalized name, baseline score)
                   ──► top unread candidates ──► Firecrawl rules page ──► applyEnrichment (eligibility, lock-in)

 Browser (anonymous visitor id)
   ├─ useQuery(hackathons.list) ── per-visitor score = prefs + Supermemory taste, re-ranked live
   └─ like / dismiss / entered ──► userActions ──► memory.remember ──► Supermemory (visitor's namespace)
                                                     └─ memory.refreshTaste ──► visitorTaste ──► live re-rank
```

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
3. In the Convex dashboard for the production deployment, set `FIRECRAWL_API_KEY` and `SUPERMEMORY_API_KEY`. For email alerts, also set `RESEND_API_KEY` (and `ALERTS_FROM` once a sending domain is verified in Resend).

Every push to `main` then deploys both the Convex backend and the site.

Optional: set `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN` in Vercel for Sentry with source maps. A read-only health check is served at `https://<deployment>.convex.site/status`.

## Adding a source

Most sites need no code: add a `genericSource({ id, label, url, baseUrl, everyHours })` entry to `convex/sources/index.ts`, and Firecrawl's JSON extraction reads the page (skipping meetups and talks). Sites that need custom parsing, like Devpost and MLH, get their own file in `convex/sources/` exporting a `SourceDefinition`. Dedupe, scoring, enrichment, and the UI pick up new sources automatically.
