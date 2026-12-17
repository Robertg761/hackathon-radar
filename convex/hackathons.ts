import { rankPublicStatusMatches } from "./lib/publicStatus";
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
import { eligibilityForVisitor, type StoredEligibilityFields } from "./lib/eligibility";
import { canadaEligibility, dedupeKey } from "./lib/normalize";
import { rankForVisitor } from "./lib/rank";
import { DEFAULT_PREFERENCES, scoreHackathon } from "./lib/scoring";
import { citesForgotten, supersededMemories, tasteChanges } from "./lib/taste";
import { checkVisitorId, visitorIdArg } from "./lib/visitor";
import { rawListing, rawListingPatch } from "./lib/validators";
import { notePending, recordRefresh } from "./taste";

const DAY = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- queries

type View = "matches" | "liked" | "entered" | "dismissed" | "all";

/**
 * Hackathons ranked for one visitor: their preferences, their like / dismiss /
 * entered state, and the taste Supermemory learned from their reactions.
 */
export const list = query({
  args: {
    visitorId: visitorIdArg,
    view: v.union(
      v.literal("matches"),
      v.literal("liked"),
      v.literal("entered"),
      v.literal("dismissed"),
      v.literal("all"),
    ),
  },
  handler: async (ctx, { visitorId, view }) => {
    checkVisitorId(visitorId);
    const now = Date.now();
    return (await rankForVisitor(ctx, visitorId, now))
      .filter((h) => matchesView(h, view as View, now))
      .sort((a, b) => b.score - a.score);
  },
});

function matchesView(
  h: { myStatus?: string; deadlineAt?: number },
  view: View,
  now: number,
) {
  switch (view) {
    case "matches":
      return h.myStatus !== "dismissed" && (h.deadlineAt === undefined || h.deadlineAt > now);
    case "liked":
      return h.myStatus === "liked";
    case "entered":
      return h.myStatus === "entered";
    case "dismissed":
      return h.myStatus === "dismissed";
    case "all":
      return true;
  }
}

export const viewerState = query({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const row = await ctx.db
      .query("viewerState")
      .withIndex("by_key", (q) => q.eq("key", visitorId))
      .unique();
    // A first-time visitor sees nothing as "new"; everything is new to them.
    return { lastSeenAt: row?.lastSeenAt ?? null };
  },
});

// ---------------------------------------------------------------- visitor actions

export const act = mutation({
  args: {
    visitorId: visitorIdArg,
    id: v.id("hackathons"),
    kind: v.union(
      v.literal("like"),
      v.literal("dismiss"),
      v.literal("entered"),
      v.literal("clear"),
    ),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, { visitorId, id, kind, reason }) => {
    checkVisitorId(visitorId);
    const h = await ctx.db.get(id);
    if (!h) throw new Error("Hackathon not found");
    const trimmed = reason?.trim().slice(0, 300) || undefined;
    const existing = await ctx.db
      .query("visitorStatus")
      .withIndex("by_visitor_hackathon", (q) =>
        q.eq("visitorId", visitorId).eq("hackathonId", id),
      )
      .unique();
    if (kind === "clear") {
      if (existing) await ctx.db.delete(existing._id);
    } else {
      const row = {
        visitorId,
        hackathonId: id,
        status:
          kind === "like"
            ? ("liked" as const)
            : kind === "dismiss"
              ? ("dismissed" as const)
              : ("entered" as const),
        reason: kind === "dismiss" ? trimmed : undefined,
        updatedAt: Date.now(),
      };
      if (existing) await ctx.db.replace(existing._id, row);
      else await ctx.db.insert("visitorStatus", row);
    }
    const actionId = await ctx.db.insert("userActions", {
      visitorId,
      hackathonId: id,
      kind,
      reason: trimmed,
      createdAt: Date.now(),
    });
    // Teach this visitor's Supermemory space (an undo un-teaches it), then
    // refresh their taste. Until that lands the page shows "learning".
    await notePending(ctx, visitorId, { actionId, hackathonId: id, name: h.name, kind });
    await ctx.scheduler.runAfter(0, internal.memory.remember, { actionId });
  },
});

export const markAllSeen = mutation({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const row = await ctx.db
      .query("viewerState")
      .withIndex("by_key", (q) => q.eq("key", visitorId))
      .unique();
    const now = Date.now();
    if (row) await ctx.db.patch(row._id, { lastSeenAt: now });
    else await ctx.db.insert("viewerState", { key: visitorId, lastSeenAt: now });
  },
});

// ---------------------------------------------------------------- scraper writes

/** Baseline score with default preferences, used for ordering and enrichment. */
async function rescore(ctx: MutationCtx, h: Doc<"hackathons">) {
  const { score, reasons } = scoreHackathon(h, DEFAULT_PREFERENCES, Date.now());
  await ctx.db.patch(h._id, { score, scoreReasons: reasons });
}

function eligibility(h: StoredEligibilityFields) {
  return canadaEligibility({
    regionsAllowed: h.regionsAllowed,
    regionsExcluded: h.regionsExcluded,
    notes: h.eligibilityNotes,
    rules: h.eligibilityEvidence?.text,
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

/**
 * Replace one visitor's learned-taste nudges for the given hackathons, and
 * record what that changed so the page can show which cards moved.
 */
export const setTaste = internalMutation({
  args: {
    visitorId: v.string(),
    updates: v.array(
      v.object({
        id: v.id("hackathons"),
        boost: v.optional(v.number()),
        reason: v.optional(v.string()),
      }),
    ),
    // Names of hackathons whose reaction the visitor took back. A nudge that
    // was not just re-checked and cites one of them no longer has a reason.
    forgotten: v.optional(v.array(v.string())),
    // The reaction this refresh was for, and Supermemory's profile after it.
    actionId: v.optional(v.id("userActions")),
    learned: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { visitorId, updates, forgotten, actionId, learned }) => {
    const before: { id: Id<"hackathons">; boost: number }[] = [];
    const after: { id: Id<"hackathons">; boost: number }[] = [];
    for (const u of updates) {
      const existing = await ctx.db
        .query("visitorTaste")
        .withIndex("by_visitor_hackathon", (q) =>
          q.eq("visitorId", visitorId).eq("hackathonId", u.id),
        )
        .unique();
      if (existing) before.push({ id: u.id, boost: existing.boost });
      if (!u.boost || !u.reason) {
        if (existing) await ctx.db.delete(existing._id);
        continue;
      }
      after.push({ id: u.id, boost: u.boost });
      const row = { visitorId, hackathonId: u.id, boost: u.boost, reason: u.reason };
      if (existing) await ctx.db.replace(existing._id, row);
      else await ctx.db.insert("visitorTaste", row);
    }
    if (forgotten?.length) {
      const checked = new Set<string>(updates.map((u) => u.id));
      const rows = await ctx.db
        .query("visitorTaste")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(1000);
      for (const row of rows) {
        if (!checked.has(row.hackathonId) && citesForgotten(row.reason, forgotten)) {
          before.push({ id: row.hackathonId, boost: row.boost });
          await ctx.db.delete(row._id);
        }
      }
    }
    await recordRefresh(ctx, visitorId, {
      actionId,
      changes: tasteChanges(before, after),
      learned,
    });
  },
});

/** Re-run scoring for every hackathon (deadlines move, preferences change). */
export const rescoreAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    for await (const h of ctx.db.query("hackathons")) {
      const canadaEligible = eligibilityForVisitor(h, "Canada");
      const { score, reasons } = scoreHackathon({ ...h, eligible: canadaEligible }, DEFAULT_PREFERENCES, now);
      await ctx.db.patch(h._id, { canadaEligible, score, scoreReasons: reasons });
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

/** Top listings this visitor hasn't reacted to yet, to score against their taste. */
export const tasteCandidates = internalQuery({
  args: { visitorId: v.string(), limit: v.number() },
  handler: async (ctx, { visitorId, limit }) => {
    const now = Date.now();
    const acted = new Set(
      (
        await ctx.db
          .query("visitorStatus")
          .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
          .take(1000)
      ).map((s) => s.hackathonId),
    );
    const rows = await ctx.db
      .query("hackathons")
      .withIndex("by_score")
      .order("desc")
      .take(200);
    return rows
      .filter((h) => !acted.has(h._id) && (h.deadlineAt === undefined || h.deadlineAt > now))
      .slice(0, limit);
  },
});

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

/**
 * Which of this visitor's earlier memories about the same hackathon should be
 * removed now that `actionId` is their latest word on it (see lib/taste.ts).
 */
export const memoriesToReplace = internalQuery({
  args: { actionId: v.id("userActions") },
  handler: async (ctx, { actionId }) => {
    const action = await ctx.db.get(actionId);
    if (!action?.visitorId) return { forget: [], superseded: false, changedMind: false };
    const rows = await ctx.db
      .query("userActions")
      .withIndex("by_visitor_hackathon", (q) =>
        q.eq("visitorId", action.visitorId).eq("hackathonId", action.hackathonId),
      )
      .order("desc")
      .take(100);
    const log = (a: Doc<"userActions">) => ({
      id: a._id,
      at: a._creationTime,
      kind: a.kind,
      memoryId: a.memoryId,
      forgottenAt: a.forgottenAt,
    });
    return supersededMemories(rows.map(log), log(action));
  },
});

export const markForgotten = internalMutation({
  args: { actionIds: v.array(v.id("userActions")) },
  handler: async (ctx, { actionIds }) => {
    for (const id of actionIds) await ctx.db.patch(id, { forgottenAt: Date.now() });
  },
});

/** Open hackathons by baseline score, for the /status health check. */
export const baselineTop = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const rows = await ctx.db.query("hackathons").withIndex("by_firstSeenAt").order("desc").take(300);
    return rankPublicStatusMatches(rows, now);
  },
});
