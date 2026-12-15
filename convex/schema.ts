import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const format = v.union(
  v.literal("online"),
  v.literal("in_person"),
  v.literal("hybrid"),
  v.literal("unknown"),
);

export const triState = v.union(v.literal("yes"), v.literal("no"), v.literal("unknown"));

export const myStatus = v.union(
  v.literal("liked"),
  v.literal("dismissed"),
  v.literal("entered"),
);

export const scoreReason = v.object({
  label: v.string(),
  points: v.number(),
});

export default defineSchema({
  // One row per real-world hackathon, merged across every site it was found on.
  hackathons: defineTable({
    dedupeKey: v.string(),
    name: v.string(),
    organizer: v.optional(v.string()),
    tagline: v.optional(v.string()),
    url: v.string(),
    imageUrl: v.optional(v.string()),
    sources: v.array(v.object({ site: v.string(), url: v.string() })),

    startsAt: v.optional(v.number()),
    endsAt: v.optional(v.number()),
    deadlineAt: v.optional(v.number()),

    prizeSummary: v.optional(v.string()),
    prizeTotalUsd: v.optional(v.number()),
    themes: v.array(v.string()),

    requiredPlatform: v.optional(v.string()),
    openEnded: triState,
    freeStack: triState,
    teamRules: v.optional(v.string()),
    minAge: v.optional(v.number()),
    regionsAllowed: v.optional(v.array(v.string())),
    regionsExcluded: v.optional(v.array(v.string())),
    eligibilityNotes: v.optional(v.string()),
    canadaEligible: triState,
    format,
    location: v.optional(v.string()),

    firstSeenAt: v.number(),
    lastSeenAt: v.number(),
    enrichedAt: v.optional(v.number()),

    score: v.number(),
    scoreReasons: v.array(scoreReason),
    tasteBoost: v.optional(v.number()),
    tasteReason: v.optional(v.string()),

    myStatus: v.optional(myStatus),
    dismissReason: v.optional(v.string()),
  })
    .index("by_dedupeKey", ["dedupeKey"])
    .index("by_score", ["score"])
    .index("by_firstSeenAt", ["firstSeenAt"])
    .index("by_enrichedAt", ["enrichedAt"]),

  // Single-row settings for the owner of this radar.
  preferences: defineTable({
    key: v.literal("owner"),
    country: v.string(),
    preferOnline: v.boolean(),
    avoidPlatformLockIn: v.boolean(),
    requireFreeStack: v.boolean(),
    minBuildDays: v.number(),
    prizeWeight: v.number(),
    hideDismissed: v.boolean(),
  }).index("by_key", ["key"]),

  // Append-only log of what the owner did, mirrored into Supermemory.
  userActions: defineTable({
    hackathonId: v.id("hackathons"),
    kind: v.union(
      v.literal("like"),
      v.literal("dismiss"),
      v.literal("entered"),
      v.literal("clear"),
    ),
    reason: v.optional(v.string()),
    createdAt: v.number(),
    memoryId: v.optional(v.string()),
    memoryError: v.optional(v.string()),
  }).index("by_hackathon", ["hackathonId"]),

  // "New since you last looked" marker.
  viewerState: defineTable({
    key: v.literal("owner"),
    lastSeenAt: v.number(),
  }).index("by_key", ["key"]),

  // Per-page cache so unchanged pages are not re-extracted.
  scrapePages: defineTable({
    url: v.string(),
    source: v.string(),
    contentHash: v.optional(v.string()),
    lastScrapedAt: v.number(),
    lastChangedAt: v.optional(v.number()),
  }).index("by_url", ["url"]),

  // One row per scrape run, shown in the UI status bar.
  scrapeRuns: defineTable({
    source: v.string(),
    kind: v.union(v.literal("listing"), v.literal("enrich")),
    startedAt: v.number(),
    finishedAt: v.optional(v.number()),
    status: v.union(
      v.literal("running"),
      v.literal("ok"),
      v.literal("skipped"),
      v.literal("error"),
    ),
    found: v.optional(v.number()),
    inserted: v.optional(v.number()),
    updated: v.optional(v.number()),
    credits: v.optional(v.number()),
    note: v.optional(v.string()),
  }).index("by_startedAt", ["startedAt"]),

  // Firecrawl credit ledger per calendar month (free plan is 1,000/month).
  creditLedger: defineTable({
    month: v.string(),
    used: v.number(),
  }).index("by_month", ["month"]),
});
