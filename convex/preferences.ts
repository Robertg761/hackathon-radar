import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { getPrefs } from "./lib/prefs";

export const get = query({
  args: {},
  handler: async (ctx) => {
    const { key: _k, ...prefs } = await getPrefs(ctx);
    if ("_id" in prefs) {
      const { _id, _creationTime, ...rest } = prefs;
      return rest;
    }
    return prefs;
  },
});

export const update = mutation({
  args: {
    preferOnline: v.optional(v.boolean()),
    avoidPlatformLockIn: v.optional(v.boolean()),
    requireFreeStack: v.optional(v.boolean()),
    minBuildDays: v.optional(v.number()),
    prizeWeight: v.optional(v.number()),
  },
  handler: async (ctx, patch) => {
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
      const { key: _k, ...defaults } = current;
      await ctx.db.insert("preferences", { ...defaults, ...clean, key: "owner" });
    }
    await ctx.scheduler.runAfter(0, internal.hackathons.rescoreAll, {});
  },
});
