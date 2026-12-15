import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { canadaEligibility, dedupeKey } from "./lib/normalize";
import { assertOwner, ownerLockEnabled } from "./lib/owner";
import { getPrefs } from "./lib/prefs";
import { scoreHackathon } from "./lib/scoring";
import { rawListing, rawListingPatch } from "./lib/validators";

const DAY = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- queries

export const list = query({
  args: {
    view: v.union(
      v.literal("matches"),
      v.literal("liked"),
      v.literal("entered"),
      v.literal("dismissed"),
      v.literal("all"),
    ),
  },
  handler: async (ctx, { view }) => {
    const now = Date.now();
    const rows = await ctx.db
      .query("hackathons")
      .withIndex("by_score")
      .order("desc")
      .take(300);
    return rows.filter((h) => {
      switch (view) {
        case "matches":
          return (
            h.myStatus !== "dismissed" &&
            (h.deadlineAt === undefined || h.deadlineAt > now)
          );
        case "liked":
          return h.myStatus === "liked";
        case "entered":
          return h.myStatus === "entered";
        case "dismissed":
          return h.myStatus === "dismissed";
        case "all":
          return true;
      }
    });
  },
});

export const viewerState = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db
      .query("viewerState")
      .withIndex("by_key", (q) => q.eq("key", "owner"))
      .unique();
    return { lastSeenAt: row?.lastSeenAt ?? 0, locked: ownerLockEnabled() };
  },
});

// ---------------------------------------------------------------- owner actions

export const act = mutation({
  args: {
    id: v.id("hackathons"),
    kind: v.union(
      v.literal("like"),
      v.literal("dismiss"),
      v.literal("entered"),
      v.literal("clear"),
    ),
    reason: v.optional(v.string()),
    ownerKey: v.optional(v.string()),
  },
  handler: async (ctx, { id, kind, reason, ownerKey }) => {
    assertOwner(ownerKey);
    const h = await ctx.db.get(id);
    if (!h) throw new Error("Hackathon not found");
    const trimmed = reason?.trim().slice(0, 300) || undefined;
    await ctx.db.patch(id, {
      myStatus:
        kind === "like"
          ? "liked"
          : kind === "dismiss"
            ? "dismissed"
            : kind === "entered"
              ? "entered"
              : undefined,
      dismissReason: kind === "dismiss" ? trimmed : undefined,
    });
    const actionId = await ctx.db.insert("userActions", {
      hackathonId: id,
      kind,
      reason: trimmed,
      createdAt: Date.now(),
    });
    if (kind !== "clear") {
      // Teach Supermemory, then refresh learned taste once it has processed.
      await ctx.scheduler.runAfter(0, internal.memory.remember, { actionId });
    }
  },
});

export const markAllSeen = mutation({
  args: { ownerKey: v.optional(v.string()) },
  handler: async (ctx, { ownerKey }) => {
    // Visitors' visits shouldn't reset the owner's "new" markers.
    if (ownerLockEnabled() && ownerKey !== process.env.OWNER_KEY) return;
    const row = await ctx.db
      .query("viewerState")
      .withIndex("by_key", (q) => q.eq("key", "owner"))
      .unique();
    const now = Date.now();
    if (row) await ctx.db.patch(row._id, { lastSeenAt: now });
    else await ctx.db.insert("viewerState", { key: "owner", lastSeenAt: now });
  },
});

// ---------------------------------------------------------------- scraper writes

async function rescore(ctx: MutationCtx, h: Doc<"hackathons">) {
  const prefs = await getPrefs(ctx);
  const { score, reasons } = scoreHackathon(h, prefs, Date.now());
  await ctx.db.patch(h._id, { score, scoreReasons: reasons });
}

function eligibility(h: {
  regionsAllowed?: string[];
  regionsExcluded?: string[];
  eligibilityNotes?: string;
}) {
  return canadaEligibility({
    regionsAllowed: h.regionsAllowed,
    regionsExcluded: h.regionsExcluded,
    notes: h.eligibilityNotes,
  });
}

/** Insert new hackathons or merge into existing ones (dedupe across sites). */
export const upsertListings = internalMutation({
  args: { source: v.string(), items: v.array(rawListing) },
  handler: async (ctx, { source, items }) => {
    const now = Date.now();
    let inserted = 0;
    let updated = 0;
    for (const item of items) {
      const key = dedupeKey(item.name);
      const existing = await ctx.db
        .query("hackathons")
        .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", key))
        .unique();

      if (!existing) {
        const doc = {
          dedupeKey: key,
          name: item.name,
          url: item.url,
          sources: [{ site: source, url: item.url }],
          organizer: item.organizer,
          tagline: item.tagline,
          imageUrl: item.imageUrl,
          startsAt: item.startsAt,
          endsAt: item.endsAt,
          deadlineAt: item.deadlineAt,
          prizeSummary: item.prizeSummary,
          prizeTotalUsd: item.prizeTotalUsd,
          themes: item.themes ?? [],
          format: item.format,
          location: item.location,
          requiredPlatform: item.requiredPlatform,
          openEnded: item.openEnded ?? "unknown",
          freeStack: item.freeStack ?? "unknown",
          teamRules: item.teamRules,
          minAge: item.minAge,
          regionsAllowed: item.regionsAllowed,
          regionsExcluded: item.regionsExcluded,
          eligibilityNotes: item.eligibilityNotes,
          canadaEligible: eligibility(item),
          firstSeenAt: now,
          lastSeenAt: now,
          score: 0,
          scoreReasons: [],
        };
        const id = await ctx.db.insert("hackathons", doc);
        await rescore(ctx, (await ctx.db.get(id))!);
        inserted++;
        continue;
      }

      // Merge: keep enriched values, fill gaps from the listing, track sources.
      const patch: Partial<Doc<"hackathons">> = { lastSeenAt: now };
      if (!existing.sources.some((s) => s.url === item.url)) {
        patch.sources = [...existing.sources, { site: source, url: item.url }];
      }
      const fillable = [
        "organizer",
        "tagline",
        "imageUrl",
        "startsAt",
        "endsAt",
        "prizeSummary",
        "prizeTotalUsd",
        "location",
      ] as const;
      for (const f of fillable) {
        if (existing[f] === undefined && item[f] !== undefined) {
          (patch as Record<string, unknown>)[f] = item[f];
        }
      }
      // Listing data is fresher for deadlines unless a detail page set it.
      if (item.deadlineAt !== undefined && !existing.enrichedAt) {
        patch.deadlineAt = item.deadlineAt;
      }
      if (existing.themes.length === 0 && item.themes?.length) {
        patch.themes = item.themes;
      }
      if (existing.format === "unknown" && item.format !== "unknown") {
        patch.format = item.format;
      }
      await ctx.db.patch(existing._id, patch);
      await rescore(ctx, (await ctx.db.get(existing._id))!);
      updated++;
    }
    return { inserted, updated };
  },
});

/** Highest-ranked hackathons that still need a detail-page read. */
export const pickForEnrichment = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    const now = Date.now();
    const candidates = await ctx.db
      .query("hackathons")
      .withIndex("by_score")
      .order("desc")
      .take(200);
    return candidates
      .filter(
        (h) =>
          !h.enrichedAt &&
          h.myStatus !== "dismissed" &&
          (h.deadlineAt === undefined || h.deadlineAt > now + DAY),
      )
      .slice(0, limit)
      .map((h) => ({ id: h._id, url: h.url, name: h.name }));
  },
});

export const applyEnrichment = internalMutation({
  args: { id: v.id("hackathons"), fields: rawListingPatch },
  handler: async (ctx, { id, fields }) => {
    const h = await ctx.db.get(id);
    if (!h) return;
    // Keep the listing's name and URL; a detail page only adds facts.
    const rest = { ...fields };
    delete rest.name;
    delete rest.url;
    const themes = rest.themes;
    delete rest.themes;
    const merged = {
      ...h,
      ...rest,
      themes: themes?.length ? themes : h.themes,
      enrichedAt: Date.now(),
    };
    await ctx.db.patch(id, {
      ...rest,
      themes: merged.themes,
      enrichedAt: merged.enrichedAt,
      canadaEligible: eligibility(merged),
    });
    await rescore(ctx, (await ctx.db.get(id))!);
  },
});

/** Mark an enrichment attempt so a broken page is not retried every run. */
export const markEnrichFailed = internalMutation({
  args: { id: v.id("hackathons") },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { enrichedAt: Date.now() });
  },
});

export const setTaste = internalMutation({
  args: {
    updates: v.array(
      v.object({
        id: v.id("hackathons"),
        boost: v.optional(v.number()),
        reason: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, { updates }) => {
    for (const u of updates) {
      const h = await ctx.db.get(u.id);
      if (!h) continue;
      await ctx.db.patch(u.id, { tasteBoost: u.boost, tasteReason: u.reason });
      await rescore(ctx, (await ctx.db.get(u.id))!);
    }
  },
});

/** Re-run scoring for every hackathon (deadlines move, preferences change). */
export const rescoreAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const prefs = await getPrefs(ctx);
    const now = Date.now();
    for await (const h of ctx.db.query("hackathons")) {
      const { score, reasons } = scoreHackathon(h, prefs, now);
      await ctx.db.patch(h._id, { score, scoreReasons: reasons });
    }
  },
});

export const getForMemory = internalQuery({
  args: { actionId: v.id("userActions") },
  handler: async (ctx, { actionId }) => {
    const action = await ctx.db.get(actionId);
    if (!action) return null;
    const h = await ctx.db.get(action.hackathonId);
    if (!h) return null;
    return { action, hackathon: h };
  },
});

export const tasteCandidates = internalQuery({
  args: { limit: v.number() },
  handler: async (ctx, { limit }) => {
    const now = Date.now();
    const rows = await ctx.db
      .query("hackathons")
      .withIndex("by_score")
      .order("desc")
      .take(200);
    return rows
      .filter((h) => !h.myStatus && (h.deadlineAt === undefined || h.deadlineAt > now))
      .slice(0, limit);
  },
});

export type HackathonId = Id<"hackathons">;

export const setActionMemory = internalMutation({
  args: {
    actionId: v.id("userActions"),
    memoryId: v.optional(v.string()),
    memoryError: v.optional(v.string()),
  },
  handler: async (ctx, { actionId, ...rest }) => {
    await ctx.db.patch(actionId, rest);
  },
});

/** Lets the UI check a saved owner key without exposing the real one. */
export const checkOwner = query({
  args: { ownerKey: v.optional(v.string()) },
  handler: async (_ctx, { ownerKey }) =>
    !ownerLockEnabled() || ownerKey === process.env.OWNER_KEY,
});
