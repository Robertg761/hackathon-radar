# Hackathon log

- **Project:** Hackathon Radar
- **Event:** Build Break
- **What it does:** Finds hackathons that fit you, explains every score, learns each visitor's taste with no login, and shows new matches live.
- **Live app:** https://hackathon-radar-six.vercel.app
- **Repo:** https://github.com/Robertg761/hackathon-radar
- **Frontend:** Vercel
- **Convex deployment:** https://determined-bird-271.convex.cloud
- **Components:** none
- **Partner stack:** convex, firecrawl, supermemory, sentry
- **Convex features:** schema, tables, indexes, queries, mutations, actions, HTTP actions, crons, scheduled functions, realtime queries
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-15T04:09:52Z
- **Last updated:** 2026-12-17T16:20:00Z

## Partner evidence

- **Convex:** schema, live queries, mutations, Node actions, crons and scheduled functions run the whole backend (`convex/schema.ts`, `convex/hackathons.ts`, `convex/scrape.ts`, `convex/crons.ts`, `app/page.tsx`)
- **Firecrawl:** scrapes Devpost, MLH, Luma, Devfolio, DoraHacks and lablab.ai listing pages and hackathon rules pages with JSON-schema extraction (`convex/integrations/firecrawl.ts`, `convex/scrape.ts`, `convex/sources/devpost.ts`, `convex/sources/mlh.ts`, `convex/sources/generic.ts`, `convex/sources/detail.ts`)
- **Supermemory:** gives each visitor their own memory space, stores each like, dismissal and entry with its reason, searches those memories to adjust scores, and reads the learned profile (`convex/integrations/supermemory.ts`, `convex/memory.ts`)
- **Sentry:** captures browser, server and edge errors in the Next.js app, and Firecrawl and Supermemory failures inside Convex actions (`instrumentation-client.ts`, `instrumentation.ts`, `sentry.server.config.ts`, `next.config.ts`, `app/global-error.tsx`, `convex/integrations/sentry.ts`)

## Log

### 2026-12-15 - 5749b77
Scaffolded a Next.js 16 app with TypeScript and Tailwind at the repo root, keeping
the existing build log, README and gitignore.

### 2026-12-15 - d37d12c
Built the backend in Convex. The schema covers hackathons, preferences, user actions,
viewer state, a page cache, a scrape run log and a Firecrawl credit ledger. A cron
scrapes Devpost through Firecrawl's JSON extraction, dedupes the same hackathon across
sites, scores it with explained reasons, and enriches top candidates from their rules
pages within a monthly credit budget. Likes, dismissals and entries go to Supermemory,
and similar memories boost or lower future scores. Unit tests cover normalizing and
scoring (`convex/schema.ts`, `convex/scrape.ts`, `convex/hackathons.ts`, `convex/memory.ts`, `tests/`).

### 2026-12-15 - 8231ca6
Built the live UI on Convex realtime queries: ranked cards with a score breakdown,
deadline countdowns, like, dismiss with a reason, and mark entered, plus a "new since
you last looked" banner. A sidebar holds live preference controls, a Supermemory
learned-taste panel and the scraper log with credit use. Added a Vercel build config
that deploys Convex on each push (`app/page.tsx`, `app/components/`, `vercel.json`).
Not deployed yet, so the scrapers have not run against a live deployment.

### 2026-12-15 - a6d651c
Went live on Vercel, with each push deploying the Convex backend through
`npx convex deploy`. Added Sentry to the Next.js app and to the Convex scraper and
memory actions. Added a read-only `/status` HTTP action. The first production
scrape pulled 9 Devpost listings through Firecrawl and enriched the top two from
their rules pages (`convex/http.ts`, `convex/integrations/sentry.ts`, `next.config.ts`).

### 2026-12-15 - bd6cd4d
Made the public site read-only for visitors: an optional `OWNER_KEY` on the Convex
deployment gates likes, dismissals, preferences and scans, so outside clicks can't
change the owner's Supermemory taste. Added MLH as a second Firecrawl source,
merged through the same dedupe and scoring (`convex/lib/owner.ts`, `convex/sources/mlh.ts`, `app/components/owner.tsx`).

### 2026-12-15 - d577c81
Made the radar personal for every visitor with no login. Each browser gets an
anonymous id, and likes, dismissals, entered marks, preferences and the "new since
you last looked" marker are stored per visitor. Rankings are computed per visitor
at read time, and each visitor has their own Supermemory space for learned taste.
Removed the owner lock, so the site is never read-only. Gave the slow MLH page a
longer timeout and made failed scrapes back off so other sources keep refreshing
(`convex/hackathons.ts`, `convex/memory.ts`, `convex/lib/visitor.ts`, `app/components/visitor.tsx`, `convex/scrape.ts`).

### 2026-12-16 - b35edee
Polished the demo for judges: a first-visit "How it works" walkthrough, a stats
strip (open matches, great fits, new for you, biggest prize), search with quick
filters, a live "scanned N minutes ago" indicator and source labels on each card.
First-time visitors now see the last day's finds as new. Rewrote the README with
a 30-second tour and partner table (`app/page.tsx`, `app/components/Intro.tsx`, `app/components/Filters.tsx`, `README.md`).

### 2026-12-16 - aafcb0f
Added Luma, Devfolio, DoraHacks and lablab.ai through a config-only generic source:
Firecrawl's JSON extraction reads any listing page and filters out meetups and talks.
Cards now lead with a plain-language verdict ("Great fit: online, $25k in prizes,
open to Canada. But must build on X.") and show the Supermemory taste reason.
Added opt-in browser notifications for new great fits (`convex/sources/generic.ts`, `convex/lib/fit.ts`, `app/components/notify.ts`).

### 2026-12-16 - a54f9c7
Added daily email digests of new great fits. Visitors subscribe with an address, a
Convex cron ranks new listings with each subscriber's own preferences and learned
taste, and Resend sends the email with a one-click unsubscribe HTTP route. Sending
stays off until a Resend key is set (`convex/alerts.ts`, `convex/alertsSend.ts`, `convex/integrations/resend.ts`, `convex/http.ts`).

### 2026-12-16 - 461fc6d
Subscribing to email alerts now sends a welcome email right away with the visitor's
current great fits, so people can see alerts work without waiting for the daily
digest. Earlier signups are covered by an idempotent backfill route, and the public
`/status` route reports alert health as counts only (`convex/alertsSend.ts`, `convex/alerts.ts`, `convex/http.ts`).

### 2026-12-16 - ecce56c
Added a deadline calendar. Each card can download its deadline as an .ics event,
and each visitor can subscribe Google, Apple or Outlook to a private feed of their
liked and entered hackathons, with a reminder a day before. The feed is a Convex
HTTP route keyed by a random token, so it updates as listings change (`convex/lib/ics.ts`, `convex/calendar.ts`, `app/components/Sidebar.tsx`).

### 2026-12-16 - 9bf4c6c
Checked all 101 open listings from the six sources: no duplicates or junk, and events
listed on more than one site merge into one card. Added `?all=1` to the status route
for this audit and a screenshot of real cards to the README (`convex/http.ts`, `docs/screenshot.png`).

### 2026-12-16 - df8a6ca
Polished phones: long titles wrap and card actions stack on narrow screens. Added
friendly error screens with a retry button that report to Sentry, more unit tests
(fit bands, visitor ids, Canada detection, calendar line folding; 20 in total), and a
GitHub Actions workflow that runs lint, typecheck and tests on every push (`app/components/HackathonCard.tsx`, `app/error.tsx`, `tests/misc.test.ts`, `.github/workflows/ci.yml`).

### 2026-12-16 - 84182eb
Gave the app a distinctive look: a radar instrument panel. A live radar scope in the
hero plots every match by fit (distance from center) and time left (angle); blips flare
as the beam sweeps, new ones ripple, and clicking one jumps to its card. Bold display
type, phosphor green on a grid field, HUD-style labels, cards with a fit-colored edge
and prize, close date and time-left readouts, a toast when a match arrives live, and
phone layout fixes. Added `npm run dev:mock` to preview the UI with sample data and no
backend (`app/components/RadarScope.tsx`, `app/page.tsx`, `app/components/HackathonCard.tsx`, `app/globals.css`, `dev/mock-convex.tsx`).


### 2026-12-16 - eb18a6d
Polish pass across the whole UI, front end only. On phones the page is about half as
long: denser cards, ten at a time with "Show more", and preferences, alerts and the
calendar in a slide-over drawer; on desktop the sidebar stays beside the list. Card
actions have labels, tooltips and pressed states, and every like, entry or dismissal
confirms with a toast that offers Undo. Added a sort menu (best fit, closing soon,
biggest prize, newest), a results count, a per-reason score breakdown with bars,
de-duplicated tags, loading skeletons, clearer empty states, one focus ring style and
more readable small text. Fixed a hydration mismatch in the radar scope, and added
tests for tags and sorting, 30 in total (`app/page.tsx`, `app/components/HackathonCard.tsx`, `app/components/Sidebar.tsx`, `app/components/Toasts.tsx`, `app/globals.css`, `lib/cards.ts`, `tests/cards.test.ts`).

### 2026-12-16 - 1317602
Made the radar work from any country and made its learning visible. Visitors pick a
country (it starts from the browser's time zone) and each listing's allowed and
excluded regions and eligibility notes are checked for it at read time; Canada's
answers are unchanged. After a like or dismissal the card shows "Learning", and when
new taste scores land the page shows which matches moved and by how much, from a
per-visitor status row on a live query. Undo now deletes the memory from Supermemory.
Scan now claims a scan in one mutation, says "already fresh" instead of refusing, and
a live ticker shows each source reporting in. Fixed "Only 1 days left". 92 tests
(`convex/lib/eligibility.ts`, `convex/lib/countries.ts`, `convex/taste.ts`, `convex/memory.ts`, `convex/lib/scan.ts`, `convex/scrapeState.ts`, `app/components/ScanTicker.tsx`, `app/components/Taste.tsx`).

### 2026-12-17 - 5b39b62
Made the hero radar behave like a real one. Blips used to flare on their own timers,
about 40 degrees after the beam had passed. Now one frame loop turns the beam and
paints each blip from the beam's bearing: brightest as it is crossed, fading until
the next pass, with new arrivals staying dark until the beam first finds them. A fast
acquisition sweep builds the first picture, then eases to cruise speed (`app/components/RadarScope.tsx`, `lib/radar.ts`, `tests/radar.test.ts`).

### 2026-12-17 - cb58d0d
Made the first minute count. A first-time visitor is asked to pick 3 hackathons they
would actually enter; each pick is a normal like, and the panel then reports which
matches moved. Cards now glide to their new rank when preferences, country, taste or
sort order change, and a card a preference moved shows by how many points. A burst
of reactions now ends in one Supermemory taste refresh instead of one each (12
searches, not 36, for three quick likes). Shared links get a preview image drawn at
build time, and the site icon is the radar mark. 147 tests
(`app/components/Picker.tsx`, `lib/picker.ts`, `app/components/FlipGrid.tsx`, `lib/scoreDeltas.ts`, `convex/lib/taste.ts`, `convex/taste.ts`, `convex/memory.ts`, `app/opengraph-image.tsx`, `app/layout.tsx`).

### 2026-12-17 - a23d2da, c6bed95
Added organizer wording and a source link to eligibility cards. Firecrawl proposes
an excerpt; the Convex enrichment pipeline only saves it if the captured page
contains the matching complete lines. Older listings can say when wording hasn’t
been verified. Checked Cloud9 and Codegeist against their official rules and
verified that the live Convex query returns both rules links and a Quebec caveat
for Canada. The public status endpoint now uses visitor-neutral scoring.
The dismiss-and-restore ranking rehearsal used the labeled local mock; it did
not exercise live Supermemory. (`convex/sources/detail.ts`,
`convex/lib/verifiedOrganizerRules.ts`, `app/components/HackathonCard.tsx`).
