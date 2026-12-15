import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { assertOwner } from "./lib/owner";
import { getPrefs } from "./lib/prefs";

export const get = query({
  args: {},
  handler: async (ctx) => {
    const p = await getPrefs(ctx);
    return {
      country: p.country,
      preferOnline: p.preferOnline,
      avoidPlatformLockIn: p.avoidPlatformLockIn,
      requireFreeStack: p.requireFreeStack,
      minBuildDays: p.minBuildDays,
      prizeWeight: p.prizeWeight,
      hideDismissed: p.hideDismissed,
    };
  },
});

export const update = mutation({
  args: {
    preferOnline: v.optional(v.boolean()),
    avoidPlatformLockIn: v.optional(v.boolean()),
    requireFreeStack: v.optional(v.boolean()),
    minBuildDays: v.optional(v.number()),
    prizeWeight: v.optional(v.number()),
    ownerKey: v.optional(v.string()),
  },
  handler: async (ctx, { ownerKey, ...patch }) => {
    assertOwner(ownerKey);
    const current = await getPrefs(ctx);
    const clean = Object.fromEntries(
      Object.entries(patch).filter(([, val]) => val !== undefined),
    );
    if (clean.minBuildDays !== undefined) {
      clean.minBuildDays = Math.max(0, Math.min(60, Number(clean.minBuildDays)));
    }
    if (clean.prizeWeight !== undefined) {
      clean.prizeWeight = Math.max(0, Math.min(2, Number(clean.prizeWeight)));
    }
    if ("_id" in current) {
      await ctx.db.patch(current._id, clean);
    } else {
      await ctx.db.insert("preferences", { ...current, ...clean, key: "owner" });
    }
    await ctx.scheduler.runAfter(0, internal.hackathons.rescoreAll, {});
  },
});
