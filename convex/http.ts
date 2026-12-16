import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { buildIcs } from "./lib/ics";

const http = httpRouter();

// Public, read-only health check: scraper runs, credit use and match counts.
// No personal data; used to check a deployment without the dashboard.
http.route({
  path: "/status",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const showAll = new URL(req.url).searchParams.get("all") === "1";
    const status = await ctx.runQuery(api.scrapeState.status, {});
    const matches = await ctx.runQuery(internal.hackathons.baselineTop, {});
    const alerts = await ctx.runQuery(internal.alerts.health, {});
    const body = {
      alerts,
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
      // ?all=1 lists every open listing (public data) for auditing dedupe and parsing.
      all: showAll
        ? matches.map((h) => ({
            name: h.name,
            score: h.score,
            sites: h.sources.map((s) => s.site).join("+"),
            deadline: h.deadlineAt ? new Date(h.deadlineAt).toISOString().slice(0, 10) : null,
            format: h.format,
            prize: h.prizeTotalUsd ?? null,
          }))
        : undefined,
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

// Sends the welcome email to subscribers who haven't had one. Idempotent: each
// address gets it at most once, so this is safe to leave public.
http.route({
  path: "/alerts/welcome-pending",
  method: "GET",
  handler: httpAction(async (ctx) => {
    const sent = await ctx.runAction(internal.alertsSend.welcomeBackfill, {});
    const health = await ctx.runQuery(internal.alerts.health, {});
    return new Response(JSON.stringify({ attempted: sent, ...health }, null, 2), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }),
});

// Same as the "Scan now" button (shares its 10-minute cooldown).
http.route({
  path: "/scan",
  method: "GET",
  handler: httpAction(async (ctx) => {
    const res = await ctx.runAction(api.scrape.scanNow, {});
    return new Response(JSON.stringify(res), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }),
});

// Private calendar feed of a visitor's liked and entered deadlines.
http.route({
  path: "/calendar.ics",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token") ?? "";
    const items = token ? await ctx.runQuery(internal.calendar.feedItems, { token }) : null;
    if (!items) return new Response("Unknown calendar link.", { status: 404 });
    return new Response(buildIcs(items, "Hackathon Radar deadlines", Date.now()), {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  }),
});

// One-click unsubscribe link from alert emails.
http.route({
  path: "/unsubscribe",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token") ?? "";
    const ok = token ? await ctx.runMutation(internal.alerts.unsubscribeByToken, { token }) : false;
    const msg = ok
      ? "You're unsubscribed from Hackathon Radar alerts."
      : "That unsubscribe link wasn't recognized.";
    return new Response(
      `<!doctype html><meta charset="utf-8"><title>Hackathon Radar</title><body style="font-family:system-ui;padding:40px">${msg}</body>`,
      { headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }),
});

export default http;
