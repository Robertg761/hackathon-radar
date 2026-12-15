import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api, internal } from "./_generated/api";

const http = httpRouter();

// Public, read-only health check: scraper runs, credit use and match counts.
// No personal data; used to check a deployment without the dashboard.
http.route({
  path: "/status",
  method: "GET",
  handler: httpAction(async (ctx) => {
    const status = await ctx.runQuery(api.scrapeState.status, {});
    const matches = await ctx.runQuery(internal.hackathons.baselineTop, {});
    const body = {
      firecrawlReady: status.firecrawlReady,
      supermemoryReady: status.supermemoryReady,
      creditsUsed: status.creditsUsed,
      creditBudget: status.creditBudget,
      // Baseline ranking with default preferences (no visitor data).
      matches: matches.length,
      enriched: matches.filter((h) => h.enrichedAt).length,
      top: matches.slice(0, 5).map((h) => ({
        name: h.name,
        score: h.score,
        prizeTotalUsd: h.prizeTotalUsd,
        deadlineAt: h.deadlineAt ? new Date(h.deadlineAt).toISOString() : null,
        canadaEligible: h.canadaEligible,
        format: h.format,
        reasons: h.scoreReasons,
      })),
      runs: status.runs.map((r) => ({
        source: r.source,
        kind: r.kind,
        status: r.status,
        startedAt: new Date(r.startedAt).toISOString(),
        found: r.found,
        inserted: r.inserted,
        credits: r.credits,
        note: r.note,
      })),
    };
    return new Response(JSON.stringify(body, null, 2), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }),
});

export default http;
