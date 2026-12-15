import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Scrape whichever listing page is due, then enrich the top new candidates.
// Each page has its own refresh interval (see convex/sources), so most ticks
// cost only a few Firecrawl credits.
crons.interval("scrape hackathon sources", { hours: 4 }, internal.scrape.tick, {});

// Deadlines move every day, so countdown-based scores need a refresh.
crons.interval("rescore hackathons", { hours: 6 }, internal.hackathons.rescoreAll, {});

// Re-apply learned taste from Supermemory to the current top listings.
crons.daily("refresh learned taste", { hourUTC: 9 }, internal.memory.refreshTaste, {});

export default crons;
