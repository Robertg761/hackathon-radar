"use node";
// The scraper: runs on a cron, pulls listing pages through Firecrawl,
// normalizes them, then enriches the best candidates from their detail pages.

import { v } from "convex/values";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  CREDITS_PER_JSON_SCRAPE,
  firecrawlConfigured,
  scrapeJson,
} from "./integrations/firecrawl";
import { reportError } from "./integrations/sentry";
import { hashString } from "./lib/normalize";
import { DETAIL_PROMPT, DETAIL_SCHEMA, parseDetail } from "./sources/detail";
import { getSource } from "./sources";

const MAX_LISTING_PAGES_PER_TICK = 2;
const MAX_ENRICH_PER_TICK = 2;
// Keep credits in reserve so enrichment never starves the listing scrapes.
const ENRICH_RESERVE_CREDITS = 150;

async function runTick(ctx: ActionCtx, force: boolean) {
  if (!firecrawlConfigured()) {
    const id = await ctx.runMutation(internal.scrapeState.startRun, {
      source: "all",
      kind: "listing",
    });
    await ctx.runMutation(internal.scrapeState.finishRun, {
      id,
      status: "skipped",
      note: "FIRECRAWL_API_KEY not set",
    });
    return;
  }

  // 1. Listing pages that are due.
  const due = await ctx.runQuery(internal.scrapeState.duePages, { force });
  for (const page of due.slice(0, MAX_LISTING_PAGES_PER_TICK)) {
    await scrapeListing(ctx, page.source, page.url);
  }

  // 2. Detail pages for the top unenriched candidates.
  const picks = await ctx.runQuery(internal.hackathons.pickForEnrichment, {
    limit: MAX_ENRICH_PER_TICK,
  });
  for (const pick of picks) {
    await enrich(ctx, pick);
  }
}

async function scrapeListing(ctx: ActionCtx, sourceId: string, url: string) {
  const source = getSource(sourceId);
  const page = source.pages.find((p) => p.url === url)!;
  const runId = await ctx.runMutation(internal.scrapeState.startRun, {
    source: sourceId,
    kind: "listing",
  });
  const left = await ctx.runQuery(internal.scrapeState.creditsLeft, {});
  if (left < CREDITS_PER_JSON_SCRAPE) {
    await ctx.runMutation(internal.scrapeState.finishRun, {
      id: runId,
      status: "skipped",
      note: "Monthly Firecrawl budget reached",
    });
    return;
  }
  try {
    const { json, markdown } = await scrapeJson(url, {
      schema: source.schema,
      prompt: source.prompt,
      waitFor: page.waitFor,
      timeout: page.timeout,
    });
    await ctx.runMutation(internal.scrapeState.spendCredits, {
      credits: CREDITS_PER_JSON_SCRAPE,
    });
    const changed = await ctx.runMutation(internal.scrapeState.recordPage, {
      source: sourceId,
      url,
      contentHash: hashString(markdown),
    });
    const items = source.parse(json, url);
    const { inserted, updated } = await ctx.runMutation(
      internal.hackathons.upsertListings,
      { source: sourceId, items },
    );
    await ctx.runMutation(internal.scrapeState.finishRun, {
      id: runId,
      status: "ok",
      found: items.length,
      inserted,
      updated,
      credits: CREDITS_PER_JSON_SCRAPE,
      note: changed ? undefined : "Page unchanged",
    });
  } catch (e) {
    await reportError(e, { area: "scrape", source: sourceId, url });
    // Back off until the page's next interval instead of retrying every tick,
    // so one slow site can't block the others.
    await ctx.runMutation(internal.scrapeState.recordAttempt, { source: sourceId, url });
    await ctx.runMutation(internal.scrapeState.finishRun, {
      id: runId,
      status: "error",
      note: errorText(e),
    });
  }
}

async function enrich(
  ctx: ActionCtx,
  pick: { id: import("./_generated/dataModel").Id<"hackathons">; url: string; name: string },
) {
  const runId = await ctx.runMutation(internal.scrapeState.startRun, {
    source: new URL(pick.url).hostname.replace(/^www\./, ""),
    kind: "enrich",
  });
  const left = await ctx.runQuery(internal.scrapeState.creditsLeft, {});
  if (left < CREDITS_PER_JSON_SCRAPE + ENRICH_RESERVE_CREDITS) {
    await ctx.runMutation(internal.scrapeState.finishRun, {
      id: runId,
      status: "skipped",
      note: "Monthly Firecrawl budget reached",
    });
    return;
  }
  try {
    const { json, markdown, sourceUrl } = await scrapeJson(pick.url, {
      schema: DETAIL_SCHEMA as unknown as Record<string, unknown>,
      prompt: DETAIL_PROMPT,
    });
    await ctx.runMutation(internal.scrapeState.spendCredits, {
      credits: CREDITS_PER_JSON_SCRAPE,
    });
    await ctx.runMutation(internal.hackathons.applyEnrichment, {
      id: pick.id,
      fields: parseDetail(json, markdown, sourceUrl),
    });
    await ctx.runMutation(internal.scrapeState.finishRun, {
      id: runId,
      status: "ok",
      found: 1,
      updated: 1,
      credits: CREDITS_PER_JSON_SCRAPE,
      note: pick.name,
    });
  } catch (e) {
    await reportError(e, { area: "enrich", url: pick.url, hackathon: pick.name });
    await ctx.runMutation(internal.hackathons.markEnrichFailed, { id: pick.id });
    await ctx.runMutation(internal.scrapeState.finishRun, {
      id: runId,
      status: "error",
      note: `${pick.name}: ${errorText(e)}`,
    });
  }
}

function errorText(e: unknown) {
  return (e instanceof Error ? e.message : String(e)).slice(0, 300);
}

/** Cron entry point. */
export const tick = internalAction({
  args: {},
  handler: async (ctx) => runTick(ctx, false),
});

/**
 * "Scan now" button. Public, so it is rate limited to protect the Firecrawl
 * budget (see lib/scan.ts). A press that does not start a scan is not an
 * error: `state` and `reason` say the data is fresh or a scan is under way.
 */
export const scanNow = action({
  args: {},
  handler: async (
    ctx,
  ): Promise<{
    started: boolean;
    state: "started" | "running" | "fresh" | "cooldown";
    reason?: string;
    lastScanAt?: number;
    retryAt?: number;
  }> => {
    const claim = await ctx.runMutation(internal.scrapeState.claimManualScan, {});
    if (!claim.start) {
      const { state, reason, lastScanAt, retryAt } = claim;
      return { started: false, state, reason, lastScanAt, retryAt };
    }
    try {
      await runTick(ctx, true);
    } finally {
      await ctx.runMutation(internal.scrapeState.finishManualScan, { claimId: claim.claimId });
    }
    return { started: true, state: "started" };
  },
});

/** Dashboard/CLI helper: `npx convex run scrape:scrapeSource '{"source":"devpost"}'`. */
export const scrapeSource = internalAction({
  args: { source: v.string() },
  handler: async (ctx, { source }) => {
    for (const page of getSource(source).pages) {
      await scrapeListing(ctx, source, page.url);
    }
  },
});
