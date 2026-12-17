// What Radar is learning about one visitor, as a small reactive row: the
// reaction it is working on right now, what the last taste refresh changed,
// and Supermemory's summary of them. The page subscribes to `status`, so the
// "learning…" state, the score changes on cards and the "What Radar has
// learned" panel all update on their own, with no polling.

import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import {
  claimRefresh as decideRefresh,
  settlePending,
  supersedePending,
  type ReactionKind,
  type TasteChange,
} from "./lib/taste";
import { checkVisitorId, visitorIdArg } from "./lib/visitor";

const RECENT_REACTIONS = 4;
// A refresh owed to reactions that were skipped in favour of one that then
// ended without a refresh. Short wait, so Supermemory has indexed them.
const OWED_REFRESH_DELAY_MS = 10_000;

/** Whether reactions are being sent to Supermemory at all. */
const supermemoryReady = () => Boolean(process.env.SUPERMEMORY_API_KEY);

async function rowFor(ctx: QueryCtx, visitorId: string) {
  return ctx.db
    .query("tasteStatus")
    .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
    .unique();
}

async function patchRow(
  ctx: MutationCtx,
  visitorId: string,
  patch: Partial<Omit<NonNullable<Awaited<ReturnType<typeof rowFor>>>, "_id" | "_creationTime">>,
) {
  const row = await rowFor(ctx, visitorId);
  if (row) await ctx.db.patch(row._id, patch);
  else await ctx.db.insert("tasteStatus", { visitorId, ...patch });
}

export const status = query({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const row = await rowFor(ctx, visitorId);
    // The visitor's current reactions are what Supermemory holds about them.
    const reactions = await ctx.db
      .query("visitorStatus")
      .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
      .take(1000);
    const latest = [...reactions]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, RECENT_REACTIONS);
    const recent = [];
    for (const r of latest) {
      const h = await ctx.db.get(r.hackathonId);
      if (h) recent.push({ hackathonId: r.hackathonId, name: h.name, status: r.status, reason: r.reason });
    }
    const count = (s: string) => reactions.filter((r) => r.status === s).length;
    return {
      ready: supermemoryReady(),
      pending: row?.pending
        ? {
            hackathonId: row.pending.hackathonId,
            name: row.pending.name,
            kind: row.pending.kind,
            since: row.pending.since,
          }
        : null,
      refreshedAt: row?.refreshedAt ?? null,
      changes: row?.changes ?? [],
      failedAt: row?.failedAt ?? null,
      reactions: { liked: count("liked"), entered: count("entered"), dismissed: count("dismissed") },
      recent,
      learned: row?.learned ?? null,
      learnedAt: row?.learnedAt ?? null,
    };
  },
});

/** Called by `hackathons.act`: Radar has noted a reaction and is learning from it. */
export async function notePending(
  ctx: MutationCtx,
  visitorId: string,
  pending: { actionId: Id<"userActions">; hackathonId: Id<"hackathons">; name: string; kind: ReactionKind },
) {
  // Without Supermemory nothing will be learned, so don't say it is.
  if (!supermemoryReady()) return;
  const row = await rowFor(ctx, visitorId);
  const next = supersedePending(row?.pending, { ...pending, since: Date.now() });
  await patchRow(ctx, visitorId, { pending: next, failedAt: undefined });
}

/**
 * A taste refresh has come due for one reaction: run it, or skip it because
 * a newer reaction from the same visitor is already on its way and its
 * refresh will cover this one too (see `claimRefresh` in lib/taste.ts).
 * Called by the actions in memory.ts before they spend Supermemory calls.
 */
export const claimRefresh = internalMutation({
  args: { visitorId: v.string(), actionId: v.optional(v.id("userActions")) },
  handler: async (ctx, { visitorId, actionId }): Promise<"run" | "skip"> => {
    const row = await rowFor(ctx, visitorId);
    const claim = decideRefresh(row?.pending, actionId, Date.now());
    if (claim.decision === "skip" && row && !row.pending?.covers) {
      await ctx.db.patch(row._id, { pending: claim.pending });
    }
    return claim.decision;
  },
});

/** Called by `hackathons.setTaste`: a refresh landed, and this is what it changed. */
export async function recordRefresh(
  ctx: MutationCtx,
  visitorId: string,
  result: {
    actionId?: Id<"userActions">;
    changes: TasteChange<Id<"hackathons">>[];
    learned?: string[];
  },
) {
  const row = await rowFor(ctx, visitorId);
  const now = Date.now();
  // A newer reaction may already be on its way; only its own refresh ends it.
  const done = !row?.pending || !result.actionId || row.pending.actionId === result.actionId;
  await patchRow(ctx, visitorId, {
    refreshedAt: now,
    changes: result.changes,
    ...(done ? { pending: undefined } : {}),
    ...(result.learned ? { learned: result.learned, learnedAt: now } : {}),
  });
}

/** A reaction that will not lead to a refresh: nothing to learn, or it failed. */
export const settle = internalMutation({
  args: { visitorId: v.string(), actionId: v.id("userActions"), failed: v.optional(v.boolean()) },
  handler: async (ctx, { visitorId, actionId, failed }) => {
    const row = await rowFor(ctx, visitorId);
    const { clear, refreshOwed } = settlePending(row?.pending, actionId);
    if (!row || !clear) return;
    await ctx.db.patch(row._id, { pending: undefined, ...(failed ? { failedAt: Date.now() } : {}) });
    // Older reactions gave up their refresh for this one, which will not
    // have one: run it for them.
    if (refreshOwed) {
      await ctx.scheduler.runAfter(OWED_REFRESH_DELAY_MS, internal.memory.refreshTaste, {
        visitorId,
        actionId,
      });
    }
  },
});

/** Cache Supermemory's profile of the visitor for the learned panel. */
export const saveLearned = internalMutation({
  args: { visitorId: v.string(), lines: v.array(v.string()) },
  handler: async (ctx, { visitorId, lines }) => {
    await patchRow(ctx, visitorId, { learned: lines, learnedAt: Date.now() });
  },
});
