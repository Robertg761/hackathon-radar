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

export const eligibilityEvidence = v.object({
  text: v.string(),
  url: v.string(),
});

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
    eligibilityEvidence: v.optional(eligibilityEvidence),
    canadaEligible: triState,
    format,
    location: v.optional(v.string()),

    firstSeenAt: v.number(),
    lastSeenAt: v.number(),
    enrichedAt: v.optional(v.number()),

    // Baseline score with default preferences. Each visitor's own score is
    // computed at read time from their preferences and learned taste.
    score: v.number(),
    scoreReasons: v.array(scoreReason),

    // Legacy single-owner fields from before per-visitor state; unused.
    tasteBoost: v.optional(v.number()),
    tasteReason: v.optional(v.string()),
    myStatus: v.optional(myStatus),
    dismissReason: v.optional(v.string()),
  })
    .index("by_dedupeKey", ["dedupeKey"])
    .index("by_score", ["score"])
    .index("by_firstSeenAt", ["firstSeenAt"])
    .index("by_enrichedAt", ["enrichedAt"]),

  // Ranking preferences, one row per visitor (key = anonymous visitor id).
  preferences: defineTable({
    key: v.string(),
    country: v.string(),
    preferOnline: v.boolean(),
    avoidPlatformLockIn: v.boolean(),
    requireFreeStack: v.boolean(),
    minBuildDays: v.number(),
    prizeWeight: v.number(),
    hideDismissed: v.boolean(),
  }).index("by_key", ["key"]),

  // Append-only log of what each visitor did, mirrored into Supermemory.
  userActions: defineTable({
    visitorId: v.optional(v.string()),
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
    // Set when the memory was removed again (the visitor undid or replaced it).
    forgottenAt: v.optional(v.number()),
  })
    .index("by_hackathon", ["hackathonId"])
    .index("by_visitor_hackathon", ["visitorId", "hackathonId"]),

  // "New since you last looked" marker, one row per visitor.
  viewerState: defineTable({
    key: v.string(),
    lastSeenAt: v.number(),
  }).index("by_key", ["key"]),

  // Each visitor's current like / dismiss / entered state per hackathon.
  visitorStatus: defineTable({
    visitorId: v.string(),
    hackathonId: v.id("hackathons"),
    status: myStatus,
    reason: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_visitor", ["visitorId"])
    .index("by_visitor_hackathon", ["visitorId", "hackathonId"]),

  // Learned taste from Supermemory: a score nudge per visitor per hackathon.
  visitorTaste: defineTable({
    visitorId: v.string(),
    hackathonId: v.id("hackathons"),
    boost: v.number(),
    reason: v.string(),
  })
    .index("by_visitor", ["visitorId"])
    .index("by_visitor_hackathon", ["visitorId", "hackathonId"]),

  // What Radar is learning about a visitor right now, one row each: the
  // reaction on its way through Supermemory, what the last taste refresh
  // changed, and Supermemory's summary of them. Drives the live "learning"
  // state and the score changes shown on cards.
  tasteStatus: defineTable({
    visitorId: v.string(),
    pending: v.optional(
      v.object({
        actionId: v.id("userActions"),
        hackathonId: v.id("hackathons"),
        name: v.string(),
        kind: v.union(
          v.literal("like"),
          v.literal("dismiss"),
          v.literal("entered"),
          v.literal("clear"),
        ),
        since: v.number(),
        // An older reaction's taste refresh was skipped in favour of this
        // one (a burst of reactions ends in a single refresh).
        covers: v.optional(v.boolean()),
      }),
    ),
    refreshedAt: v.optional(v.number()),
    changes: v.optional(v.array(v.object({ hackathonId: v.id("hackathons"), delta: v.number() }))),
    failedAt: v.optional(v.number()),
    learned: v.optional(v.array(v.string())),
    learnedAt: v.optional(v.number()),
  }).index("by_visitor", ["visitorId"]),

  // Email digests of new great fits (sent through Resend), one per visitor.
  // Private calendar feed per visitor (a random token, not the visitor id).
  calendarFeeds: defineTable({
    visitorId: v.string(),
    token: v.string(),
  })
    .index("by_visitor", ["visitorId"])
    .index("by_token", ["token"]),

  alertSubscriptions: defineTable({
    visitorId: v.string(),
    email: v.string(),
    token: v.string(),
    active: v.boolean(),
    createdAt: v.number(),
    lastSentAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    welcomedAt: v.optional(v.number()),
  })
    .index("by_visitor", ["visitorId"])
    .index("by_token", ["token"])
    .index("by_active", ["active"]),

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

  // One row per accepted "Scan now" press. Claiming is a single mutation, so
  // two presses at the same moment cannot both start a scan.
  scanClaims: defineTable({
    claimedAt: v.number(),
    finishedAt: v.optional(v.number()),
  }).index("by_claimedAt", ["claimedAt"]),

  // Firecrawl credit ledger per calendar month (free plan is 1,000/month).
  creditLedger: defineTable({
    month: v.string(),
    used: v.number(),
  }).index("by_month", ["month"]),
});
