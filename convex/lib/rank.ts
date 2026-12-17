import type { QueryCtx } from "../_generated/server";
import { countryChoice } from "./countries";
import { eligibilityForVisitor } from "./eligibility";
import { getPrefs } from "./prefs";
import { withVerifiedOrganizerRules } from "./verifiedOrganizerRules";
import { scoreHackathon } from "./scoring";

/**
 * Score the top hackathons for one visitor: their preferences (including
 * whether each one is open to their country), their like / dismiss / entered
 * state, and their learned Supermemory taste.
 */
export async function rankForVisitor(ctx: QueryCtx, visitorId: string, now: number) {
  const saved = await getPrefs(ctx, visitorId);
  const prefs = { ...saved, country: countryChoice(saved.country) };
  const statuses = new Map(
    (
      await ctx.db
        .query("visitorStatus")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(1000)
    ).map((s) => [s.hackathonId, s]),
  );
  const tastes = new Map(
    (
      await ctx.db
        .query("visitorTaste")
        .withIndex("by_visitor", (q) => q.eq("visitorId", visitorId))
        .take(1000)
    ).map((t) => [t.hackathonId, t]),
  );
  const rows = await ctx.db.query("hackathons").withIndex("by_score").order("desc").take(300);
  return rows.map((row) => {
    const h = withVerifiedOrganizerRules(row, now);
    const status = statuses.get(h._id);
    const taste = tastes.get(h._id);
    const eligible = eligibilityForVisitor(h, prefs.country);
    const { score, reasons } = scoreHackathon(
      { ...h, eligible, tasteBoost: taste?.boost, tasteReason: taste?.reason },
      prefs,
      now,
    );
    return {
      ...h,
      // The effective country verdict, which can supersede the stored cache.
      eligible,
      score,
      scoreReasons: reasons,
      myStatus: status?.status,
      dismissReason: status?.reason,
    };
  });
}
