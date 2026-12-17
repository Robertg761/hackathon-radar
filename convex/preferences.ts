import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { ANYWHERE, countryChoice, isCountryChoice } from "./lib/countries";
import { getPrefs } from "./lib/prefs";
import { DEFAULT_PREFERENCES } from "./lib/scoring";
import { checkVisitorId, visitorIdArg } from "./lib/visitor";

export const get = query({
  args: { visitorId: visitorIdArg },
  handler: async (ctx, { visitorId }) => {
    checkVisitorId(visitorId);
    const p = await getPrefs(ctx, visitorId);
    return {
      country: countryChoice(p.country),
      // False until this visitor has a saved row; the page then suggests a
      // starting country from the browser (see `suggestCountry`).
      saved: "_id" in p,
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
    country: v.optional(v.string()),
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
    if (clean.country !== undefined && !isCountryChoice(clean.country)) {
      throw new Error("Pick a country from the list.");
    }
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

/**
 * Give a first-time visitor a starting country (the page guesses one from the
 * browser's time zone or language). Does nothing once preferences are saved,
 * so it can never override a choice the visitor made. Returns their country.
 */
export const suggestCountry = mutation({
  args: { visitorId: visitorIdArg, country: v.string() },
  handler: async (ctx, { visitorId, country }) => {
    checkVisitorId(visitorId);
    const current = await getPrefs(ctx, visitorId);
    if ("_id" in current) return countryChoice(current.country);
    const start = isCountryChoice(country) ? country : ANYWHERE;
    await ctx.db.insert("preferences", { ...DEFAULT_PREFERENCES, key: visitorId, country: start });
    return start;
  },
});
