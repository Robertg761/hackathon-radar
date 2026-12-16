// Bookkeeping for the scraper: page cache, run log, and Firecrawl credit ledger.

import { v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { MANUAL_SCAN_COOLDOWN_MS, decideManualScan, scanMessage } from "./lib/scan";
import { SOURCES } from "./sources";

const HOUR = 60 * 60 * 1000;

/** Free plan is 1,000 credits/month; keep a margin. Override with env var. */
export function monthlyBudget() {
  const n = Number(process.env.FIRECRAWL_MONTHLY_BUDGET);
  return Number.isFinite(n) && n > 0 ? n : 900;
}

export function monthKey(t = Date.now()) {
  return new Date(t).toISOString().slice(0, 7);
}

/** Listing pages whose refresh interval has passed, oldest first. */
export const duePages = internalQuery({
  args: { force: v.boolean() },
  handler: async (ctx, { force }) => {
    const now = Date.now();
    const due: { source: string; url: string; lastScrapedAt: number }[] = [];
    for (const source of SOURCES) {
      for (const page of source.pages) {
        const row = await ctx.db
          .query("scrapePages")
          .withIndex("by_url", (q) => q.eq("url", page.url))
          .unique();
        const last = row?.lastScrapedAt ?? 0;
        if (force || now - last >= page.everyHours * HOUR) {
          due.push({ source: source.id, url: page.url, lastScrapedAt: last });
        }
      }
    }
    return due.sort((a, b) => a.lastScrapedAt - b.lastScrapedAt);
  },
});

export const creditsLeft = internalQuery({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("creditLedger")
      .withIndex("by_month", (q) => q.eq("month", monthKey()))
      .unique();
    return monthlyBudget() - (row?.used ?? 0);
  },
});

export const spendCredits = internalMutation({
  args: { credits: v.number() },
  handler: async (ctx, { credits }) => {
    const month = monthKey();
    const row = await ctx.db
      .query("creditLedger")
      .withIndex("by_month", (q) => q.eq("month", month))
      .unique();
    if (row) await ctx.db.patch(row._id, { used: row.used + credits });
    else await ctx.db.insert("creditLedger", { month, used: credits });
  },
});

/** Record a page scrape. Returns true when the content changed since last time. */
export const recordPage = internalMutation({
  args: { source: v.string(), url: v.string(), contentHash: v.string() },
  handler: async (ctx, { source, url, contentHash }) => {
    const now = Date.now();
    const row = await ctx.db
      .query("scrapePages")
      .withIndex("by_url", (q) => q.eq("url", url))
      .unique();
    if (!row) {
      await ctx.db.insert("scrapePages", {
        url,
        source,
        contentHash,
        lastScrapedAt: now,
        lastChangedAt: now,
      });
      return true;
    }
    const changed = row.contentHash !== contentHash;
    await ctx.db.patch(row._id, {
      contentHash,
      lastScrapedAt: now,
      ...(changed ? { lastChangedAt: now } : {}),
    });
    return changed;
  },
});

/** Record a failed scrape so the page waits for its normal interval. */
export const recordAttempt = internalMutation({
  args: { source: v.string(), url: v.string() },
  handler: async (ctx, { source, url }) => {
    const row = await ctx.db
      .query("scrapePages")
      .withIndex("by_url", (q) => q.eq("url", url))
      .unique();
    if (row) await ctx.db.patch(row._id, { lastScrapedAt: Date.now() });
    else await ctx.db.insert("scrapePages", { url, source, lastScrapedAt: Date.now() });
  },
});

export const startRun = internalMutation({
  args: { source: v.string(), kind: v.union(v.literal("listing"), v.literal("enrich")) },
  handler: async (ctx, args) =>
    ctx.db.insert("scrapeRuns", { ...args, startedAt: Date.now(), status: "running" }),
});

export const finishRun = internalMutation({
  args: {
    id: v.id("scrapeRuns"),
    status: v.union(v.literal("ok"), v.literal("skipped"), v.literal("error")),
    found: v.optional(v.number()),
    inserted: v.optional(v.number()),
    updated: v.optional(v.number()),
    credits: v.optional(v.number()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { id, ...rest }) => {
    await ctx.db.patch(id, { ...rest, finishedAt: Date.now() });
  },
});

/**
 * "Scan now" asks here before it starts. The check and the claim are one
 * transaction, so two presses at once cannot both start a scan, and a press
 * while the data is fresh is answered with when it was last read instead.
 */
export const claimManualScan = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const claim = await ctx.db.query("scanClaims").withIndex("by_claimedAt").order("desc").first();
    const recent = await ctx.db
      .query("scrapeRuns")
      .withIndex("by_startedAt", (q) => q.gt("startedAt", now - MANUAL_SCAN_COOLDOWN_MS))
      .order("desc")
      .take(50);
    const decision = decideManualScan(
      {
        lastClaimAt: claim?.claimedAt,
        lastClaimDone: claim?.finishedAt !== undefined,
        runningSince: recent.find((r) => r.status === "running")?.startedAt,
        lastListingOkAt: recent.find((r) => r.kind === "listing" && r.status === "ok")?.startedAt,
      },
      now,
    );
    if (!decision.start) {
      return { ...decision, claimId: null, reason: scanMessage(decision, now) };
    }
    return { start: true as const, claimId: await ctx.db.insert("scanClaims", { claimedAt: now }) };
  },
});

/** Mark a claimed scan as over, whether it worked or not. */
export const finishManualScan = internalMutation({
  args: { claimId: v.id("scanClaims") },
  handler: async (ctx, { claimId }) => {
    await ctx.db.patch(claimId, { finishedAt: Date.now() });
  },
});

/** Status for the UI: recent runs, credit use, and which partners are configured. */
export const status = query({
  args: {},
  handler: async (ctx) => {
    const runs = await ctx.db
      .query("scrapeRuns")
      .withIndex("by_startedAt")
      .order("desc")
      .take(8);
    const ledger = await ctx.db
      .query("creditLedger")
      .withIndex("by_month", (q) => q.eq("month", monthKey()))
      .unique();
    return {
      runs,
      creditsUsed: ledger?.used ?? 0,
      creditBudget: monthlyBudget(),
      sources: SOURCES.map((s) => ({ id: s.id, label: s.label })),
      firecrawlReady: Boolean(process.env.FIRECRAWL_API_KEY),
      supermemoryReady: Boolean(process.env.SUPERMEMORY_API_KEY),
    };
  },
});
