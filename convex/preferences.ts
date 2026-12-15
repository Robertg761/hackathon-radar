import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getPrefs } from "./lib/prefs";
import { checkVisitorId, visitorIdArg } from "./lib/visitor";

export const get = query({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const p = await getPrefs(ctx, visitorId);
    return {
      country: p.country,
      preferOnline: p.preferOnline,
      avoidPlatformLockIn: p.avoidPlatformLockIn,
      requireFreeStack: p.requireFreeStack,
      minBuildDays: p.minBuildDays,
      prizeWeight: p.prizeWeight,
    };
  },
});

/** Change this visitor's preferences. Rankings update live through `list`. */
export const update = mutation({
  args: {
    visitorId: visitorIdArg,
    preferOnline: v.optional(v.boolean()),
    avoidPlatformLockIn: v.optional(v.boolean()),
    requireFreeStack: v.optional(v.boolean()),
    minBuildDays: v.optional(v.number()),
    prizeWeight: v.optional(v.number()),
  },
  handler: async (ctx, { visitorId, ...patch }) => {
    checkVisitorId(visitorId);
    const current = await getPrefs(ctx, visitorId);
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
      await ctx.db.insert("preferences", { ...current, ...clean, key: visitorId });
    }
  },
});
