"use node";
// Supermemory wiring: remember every like / dismiss / entered with its reason
// in that visitor's own memory space (and forget it again when they undo it),
// then use those memories to nudge the ranking of listings the visitor hasn't
// reacted to yet.

import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import {
  forgetReactions,
  learnedProfile,
  reactionIndexed,
  rememberReaction,
  supermemoryConfigured,
  tasteFor,
} from "./integrations/supermemory";
import { reportError } from "./integrations/sentry";
import { describeHackathon } from "./lib/prefs";
import { checkVisitorId } from "./lib/visitor";

const TASTE_CANDIDATES = 12;
// Supermemory indexes a new reaction asynchronously, and a search only finds
// it afterwards. The document's status is readable (documents.get reports
// queued → … → indexing → done), so look after 8 s and again after 20 s and
// score as soon as it says "done". If it still isn't, score at 45 s anyway,
// which is the fixed wait this app used before. Either way the 12 searches
// run at most once per reaction, and once for a whole burst of reactions:
// a refresh that comes due while a newer reaction from the same visitor is
// on its way is skipped, because that one's refresh covers it (`superseded`).
const TASTE_CHECKS_MS = [8_000, 20_000];
const TASTE_DELAY_MS = 45_000;
// Removing a memory only has to leave the search index, which is quicker.
const FORGET_DELAY_MS = 10_000;

export const remember = internalAction({
  args: { actionId: v.id("userActions") },
  handler: async (ctx, { actionId }) => {
    if (!supermemoryConfigured()) return;
    const data = await ctx.runQuery(internal.hackathons.getForMemory, { actionId });
    if (!data || !data.action.visitorId) return;
    const visitorId = data.action.visitorId;
    const { kind } = data.action;

    // The latest reaction replaces what the visitor said about this hackathon
    // before, so an undo (or a like turned into a dismissal) stops shaping
    // their ranking.
    const earlier = await ctx.runQuery(internal.hackathons.memoriesToReplace, { actionId });
    const forgetting = await forget(ctx, visitorId, earlier.forget);
    const forgot = forgetting === "gone";

    let remembered: string | null = null;
    let failed = forgetting === "kept";
    if (kind !== "clear") {
      try {
        const memoryId = await rememberReaction({
          visitorId,
          actionId,
          kind,
          hackathonName: data.hackathon.name,
          description: describeHackathon(data.hackathon),
          reason: data.action.reason,
        });
        await ctx.runMutation(internal.hackathons.setActionMemory, { actionId, memoryId });
        remembered = memoryId;
        // Undone while Supermemory was still answering? The undo found nothing
        // to remove then, so take this memory straight back out.
        const now = await ctx.runQuery(internal.hackathons.memoriesToReplace, { actionId });
        if (
          now.superseded &&
          (await forget(ctx, visitorId, [{ actionId, memoryId }])) === "gone"
        ) {
          remembered = null;
        }
      } catch (e) {
        failed = true;
        await reportError(e, { area: "memory", step: "remember", actionId });
        await ctx.runMutation(internal.hackathons.setActionMemory, {
          actionId,
          memoryError: errorText(e),
        });
      }
    }

    // Nudges that cite this hackathon lose their reason when the visitor
    // takes their reaction back or reverses it.
    const forgotten =
      forgot && (kind === "clear" || earlier.changedMind) ? [data.hackathon.name] : undefined;
    if (remembered) {
      await ctx.scheduler.runAfter(TASTE_CHECKS_MS[0], internal.memory.tasteWhenReady, {
        visitorId,
        actionId,
        memoryId: remembered,
        addedAt: Date.now(),
        check: 0,
        forgotten,
      });
    } else if (forgot) {
      await ctx.scheduler.runAfter(FORGET_DELAY_MS, internal.memory.refreshTaste, {
        visitorId,
        actionId,
        forgotten,
      });
    } else {
      // Nothing changed in Supermemory, so no refresh is coming.
      await ctx.runMutation(internal.taste.settle, { visitorId, actionId, failed });
    }
  },
});

/**
 * Refresh taste as soon as Supermemory has indexed the new reaction, instead
 * of always waiting the full delay.
 */
export const tasteWhenReady = internalAction({
  args: {
    visitorId: v.string(),
    actionId: v.id("userActions"),
    memoryId: v.string(),
    addedAt: v.number(),
    check: v.number(),
    forgotten: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { memoryId, addedAt, check, ...refresh }) => {
    if (await superseded(ctx, refresh)) return;
    // A failed status read is not a failed reaction: just keep waiting.
    const ready = await reactionIndexed(refresh.visitorId, memoryId).catch(() => false);
    if (ready) {
      await ctx.scheduler.runAfter(0, internal.memory.refreshTaste, refresh);
      return;
    }
    const elapsed = Date.now() - addedAt;
    const next = TASTE_CHECKS_MS[check + 1];
    if (next !== undefined) {
      await ctx.scheduler.runAfter(Math.max(0, next - elapsed), internal.memory.tasteWhenReady, {
        ...refresh,
        memoryId,
        addedAt,
        check: check + 1,
      });
    } else {
      await ctx.scheduler.runAfter(
        Math.max(0, TASTE_DELAY_MS - elapsed),
        internal.memory.refreshTaste,
        refresh,
      );
    }
  },
});

/**
 * Whether a newer reaction from this visitor is already on its way, so this
 * one's refresh can be left to it. Nudges that rest on a reaction the visitor
 * took back are still cleared now: that needs no Supermemory call.
 */
async function superseded(
  ctx: ActionCtx,
  refresh: { visitorId: string; actionId?: Id<"userActions">; forgotten?: string[] },
) {
  const { visitorId, actionId, forgotten } = refresh;
  if (!actionId) return false;
  const decision = await ctx.runMutation(internal.taste.claimRefresh, { visitorId, actionId });
  if (decision !== "skip") return false;
  if (forgotten?.length) {
    await ctx.runMutation(internal.hackathons.setTaste, {
      visitorId,
      updates: [],
      forgotten,
      actionId,
    });
  }
  return true;
}

/**
 * Remove memories from Supermemory and mark their actions as forgotten.
 * "none": there was nothing to remove. "kept": Supermemory could not remove
 * them; they stay unmarked, so the visitor's next action on this hackathon
 * tries again.
 */
async function forget(
  ctx: ActionCtx,
  visitorId: string,
  memories: { actionId: Id<"userActions">; memoryId: string }[],
): Promise<"none" | "gone" | "kept"> {
  if (memories.length === 0) return "none";
  try {
    const { gone, failed } = await forgetReactions(
      visitorId,
      memories.map((m) => m.memoryId),
    );
    if (failed.length) {
      await reportError(new Error(`Supermemory kept a memory: ${failed[0].error}`), {
        area: "memory",
        step: "forget",
        count: failed.length,
      });
    }
    const actionIds = memories.filter((m) => gone.includes(m.memoryId)).map((m) => m.actionId);
    if (actionIds.length === 0) return "kept";
    await ctx.runMutation(internal.hackathons.markForgotten, { actionIds });
    return "gone";
  } catch (e) {
    await reportError(e, { area: "memory", step: "forget" });
    return "kept";
  }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

export const refreshTaste = internalAction({
  args: {
    visitorId: v.string(),
    // Hackathons whose reaction was just taken back (see hackathons.setTaste).
    forgotten: v.optional(v.array(v.string())),
    // The reaction this refresh is for; its "learning" state ends when it lands.
    actionId: v.optional(v.id("userActions")),
  },
  handler: async (ctx, { visitorId, forgotten, actionId }) => {
    if (!supermemoryConfigured()) return;
    if (await superseded(ctx, { visitorId, forgotten, actionId })) return;
    const candidates = await ctx.runQuery(internal.hackathons.tasteCandidates, {
      visitorId,
      limit: TASTE_CANDIDATES,
    });
    const [learned, ...updates] = await Promise.all([
      // One profile read per refresh keeps the learned panel current.
      learnedProfile(visitorId).catch(() => undefined),
      ...candidates.map(async (h) => {
        try {
          const t = await tasteFor(visitorId, describeHackathon(h));
          return { id: h._id, boost: t?.boost, reason: t?.reason };
        } catch (e) {
          await reportError(e, { area: "memory", step: "taste", hackathon: h.name });
          return null;
        }
      }),
    ]);
    await ctx.runMutation(internal.hackathons.setTaste, {
      visitorId,
      updates: updates.filter((u) => u !== null),
      forgotten,
      actionId,
      learned,
    });
  },
});

/**
 * "What Radar has learned about you", read from this visitor's Supermemory
 * profile. The result is also cached on their tasteStatus row, which is what
 * the panel shows; this is called when that cache is missing or old.
 */
export const learned = action({
  args: { visitorId: v.string() },
  handler: async (ctx, { visitorId }): Promise<{ ready: boolean; lines: string[] }> => {
    checkVisitorId(visitorId);
    if (!supermemoryConfigured()) return { ready: false, lines: [] };
    let lines: string[];
    try {
      lines = await learnedProfile(visitorId);
    } catch (e) {
      // A brand-new visitor has no profile yet; that's not an error worth reporting.
      if (!/not.?found|404/i.test(String(e))) {
        await reportError(e, { area: "memory", step: "profile" });
        return { ready: true, lines: [] };
      }
      lines = [];
    }
    await ctx.runMutation(internal.taste.saveLearned, { visitorId, lines });
    return { ready: true, lines };
  },
});
