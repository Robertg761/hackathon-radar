import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Scrape whichever listing page is due, then enrich the top new candidates.
// Each page has its own refresh interval (see convex/sources), so most ticks
// cost only a few Firecrawl credits.
crons.interval("scrape hackathon sources", { hours: 4 }, internal.scrape.tick, {});

// Deadlines move every day, so the baseline scores need a refresh.
crons.interval("rescore hackathons", { hours: 6 }, internal.hackathons.rescoreAll, {});

// Email each alert subscriber the new great fits, once a day (morning in North America).
crons.daily("email new great fits", { hourUTC: 14 }, internal.alertsSend.sendDigests, {});

export default crons;
