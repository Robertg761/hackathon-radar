import type { QueryCtx } from "../_generated/server";
import { DEFAULT_PREFERENCES } from "./scoring";

export async function getPrefs(ctx: QueryCtx) {
  const row = await ctx.db
    .query("preferences")
    .withIndex("by_key", (q) => q.eq("key", "owner"))
    .unique();
  return row ?? { ...DEFAULT_PREFERENCES, key: "owner" as const };
}

/** One-line description of a hackathon, used as Supermemory content and query. */
export function describeHackathon(h: {
  name: string;
  organizer?: string;
  tagline?: string;
  themes: string[];
  format: string;
  prizeSummary?: string;
  requiredPlatform?: string;
  teamRules?: string;
  eligibilityNotes?: string;
}) {
  return [
    h.name,
    h.organizer && `by ${h.organizer}`,
    h.tagline,
    h.themes.length ? `Themes: ${h.themes.join(", ")}` : undefined,
    `Format: ${h.format.replace("_", " ")}`,
    h.prizeSummary && `Prizes: ${h.prizeSummary}`,
    h.requiredPlatform ? `Must build on ${h.requiredPlatform}` : undefined,
    h.teamRules,
    h.eligibilityNotes,
  ]
    .filter(Boolean)
    .join(". ");
}
