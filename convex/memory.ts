"use node";
// Supermemory wiring: remember every like / dismiss / entered with its reason,
// then use those memories to nudge the ranking of listings not yet acted on.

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

const TASTE_CANDIDATES = 15;
// Supermemory processes new documents asynchronously; give it a moment.
const TASTE_DELAY_MS = 45_000;

export const remember = internalAction({
  args: { actionId: v.id("userActions") },
  handler: async (ctx, { actionId }) => {
    if (!supermemoryConfigured()) return;
    const data = await ctx.runQuery(internal.hackathons.getForMemory, { actionId });
    if (!data || data.action.kind === "clear") return;
    try {
      const memoryId = await rememberReaction({
        actionId,
        kind: data.action.kind,
        hackathonName: data.hackathon.name,
        description: describeHackathon(data.hackathon),
        reason: data.action.reason,
      });
      await ctx.runMutation(internal.hackathons.setActionMemory, { actionId, memoryId });
      await ctx.scheduler.runAfter(TASTE_DELAY_MS, internal.memory.refreshTaste, {});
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
  args: {},
  handler: async (ctx) => {
    if (!supermemoryConfigured()) return;
    const candidates = await ctx.runQuery(internal.hackathons.tasteCandidates, {
      limit: TASTE_CANDIDATES,
    });
    const updates = await Promise.all(
      candidates.map(async (h) => {
        try {
          const t = await tasteFor(describeHackathon(h));
          return { id: h._id, boost: t?.boost, reason: t?.reason };
        } catch (e) {
          await reportError(e, { area: "memory", step: "taste", hackathon: h.name });
          return { id: h._id, boost: h.tasteBoost, reason: h.tasteReason };
        }
      }),
    );
    await ctx.runMutation(internal.hackathons.setTaste, { updates });
  },
});

/** "What Radar has learned about you", read from Supermemory's profile. */
export const learned = action({
  args: {},
  handler: async (): Promise<{ ready: boolean; lines: string[] }> => {
    if (!supermemoryConfigured()) return { ready: false, lines: [] };
    try {
      return { ready: true, lines: await learnedProfile() };
    } catch (e) {
      await reportError(e, { area: "memory", step: "profile" });
      return { ready: true, lines: [] };
    }
  },
});
