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
  rememberReaction,
  supermemoryConfigured,
  tasteFor,
} from "./integrations/supermemory";
import { reportError } from "./integrations/sentry";
import { describeHackathon } from "./lib/prefs";
import { checkVisitorId } from "./lib/visitor";

const TASTE_CANDIDATES = 12;
// Supermemory processes new documents asynchronously; give it a moment.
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
    const forgot = await forget(ctx, visitorId, earlier.forget);

    let remembered = false;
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
        remembered = true;
        // Undone while Supermemory was still answering? The undo found nothing
        // to remove then, so take this memory straight back out.
        const now = await ctx.runQuery(internal.hackathons.memoriesToReplace, { actionId });
        if (now.superseded) {
          remembered = !(await forget(ctx, visitorId, [{ actionId, memoryId }]));
        }
      } catch (e) {
        await reportError(e, { area: "memory", step: "remember", actionId });
        await ctx.runMutation(internal.hackathons.setActionMemory, {
          actionId,
          memoryError: errorText(e),
        });
      }
    }

    if (remembered) {
      await ctx.scheduler.runAfter(TASTE_DELAY_MS, internal.memory.refreshTaste, {
        visitorId,
        forgotten: forgot && earlier.changedMind ? [data.hackathon.name] : undefined,
      });
    } else if (forgot) {
      await ctx.scheduler.runAfter(FORGET_DELAY_MS, internal.memory.refreshTaste, {
        visitorId,
        forgotten: [data.hackathon.name],
      });
    }
  },
});

/** Remove memories from Supermemory and mark their actions. True if any went. */
async function forget(
  ctx: ActionCtx,
  visitorId: string,
  memories: { actionId: Id<"userActions">; memoryId: string }[],
) {
  if (memories.length === 0) return false;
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
    if (actionIds.length) {
      await ctx.runMutation(internal.hackathons.markForgotten, { actionIds });
    }
    return actionIds.length > 0;
  } catch (e) {
    // Left unmarked, so the visitor's next action on this hackathon retries.
    await reportError(e, { area: "memory", step: "forget" });
    return false;
  }
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

export const refreshTaste = internalAction({
  args: {
    visitorId: v.string(),
    // Hackathons whose reaction was just taken back (see hackathons.setTaste).
    forgotten: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { visitorId, forgotten }) => {
    if (!supermemoryConfigured()) return;
    const candidates = await ctx.runQuery(internal.hackathons.tasteCandidates, {
      visitorId,
      limit: TASTE_CANDIDATES,
    });
    const updates = await Promise.all(
      candidates.map(async (h) => {
        try {
          const t = await tasteFor(visitorId, describeHackathon(h));
          return { id: h._id, boost: t?.boost, reason: t?.reason };
        } catch (e) {
          await reportError(e, { area: "memory", step: "taste", hackathon: h.name });
          return null;
        }
      }),
    );
    await ctx.runMutation(internal.hackathons.setTaste, {
      visitorId,
      updates: updates.filter((u) => u !== null),
      forgotten,
    });
  },
});

/** "What Radar has learned about you", read from this visitor's Supermemory profile. */
export const learned = action({
  args: { visitorId: v.string() },
  handler: async (_ctx, { visitorId }): Promise<{ ready: boolean; lines: string[] }> => {
    checkVisitorId(visitorId);
    if (!supermemoryConfigured()) return { ready: false, lines: [] };
    try {
      return { ready: true, lines: await learnedProfile(visitorId) };
    } catch (e) {
      // A brand-new visitor has no profile yet; that's not an error worth reporting.
      if (!/not.?found|404/i.test(String(e))) {
        await reportError(e, { area: "memory", step: "profile" });
      }
      return { ready: true, lines: [] };
    }
  },
});
