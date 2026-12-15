"use node";
// Supermemory wiring: remember every like / dismiss / entered with its reason
// in that visitor's own memory space, then use those memories to nudge the
// ranking of listings the visitor hasn't reacted to yet.

import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import {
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

export const remember = internalAction({
  args: { actionId: v.id("userActions") },
  handler: async (ctx, { actionId }) => {
    if (!supermemoryConfigured()) return;
    const data = await ctx.runQuery(internal.hackathons.getForMemory, { actionId });
    if (!data || data.action.kind === "clear" || !data.action.visitorId) return;
    const visitorId = data.action.visitorId;
    try {
      const memoryId = await rememberReaction({
        visitorId,
        actionId,
        kind: data.action.kind,
        hackathonName: data.hackathon.name,
        description: describeHackathon(data.hackathon),
        reason: data.action.reason,
      });
      await ctx.runMutation(internal.hackathons.setActionMemory, { actionId, memoryId });
      await ctx.scheduler.runAfter(TASTE_DELAY_MS, internal.memory.refreshTaste, { visitorId });
    } catch (e) {
      await reportError(e, { area: "memory", step: "remember", actionId });
      await ctx.runMutation(internal.hackathons.setActionMemory, {
        actionId,
        memoryError: (e instanceof Error ? e.message : String(e)).slice(0, 300),
      });
    }
  },
});

export const refreshTaste = internalAction({
  args: { visitorId: v.string() },
  handler: async (ctx, { visitorId }) => {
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
