"use node";
// Firecrawl partner integration: the only file that talks to Firecrawl.
// Used from Node actions in ../scrape.ts.

import Firecrawl from "@mendable/firecrawl-js";
import { eligibilitySourceUrl } from "../lib/eligibilityEvidence";

/** Credits Firecrawl bills per page: 1 base + 4 for LLM JSON extraction. */
export const CREDITS_PER_JSON_SCRAPE = 5;

let client: Firecrawl | null = null;

function getClient(): Firecrawl {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) {
    throw new Error("FIRECRAWL_API_KEY is not set in the Convex environment");
  }
  client ??= new Firecrawl({ apiKey });
  return client;
}

export function firecrawlConfigured() {
  return Boolean(process.env.FIRECRAWL_API_KEY);
}

/**
 * Scrape one page and have Firecrawl extract structured JSON with the given
 * schema. Returns the JSON plus a hash-able snapshot of the page markdown.
 */
export async function scrapeJson(
  url: string,
  opts: { schema: Record<string, unknown>; prompt: string; waitFor?: number; timeout?: number },
): Promise<{ json: unknown; markdown: string; sourceUrl?: string }> {
  const doc = await getClient().scrape(url, {
    formats: ["markdown", { type: "json", schema: opts.schema, prompt: opts.prompt }],
    onlyMainContent: true,
    waitFor: opts.waitFor,
    blockAds: true,
    // Reuse Firecrawl's own cached copy if it is under an hour old.
    maxAge: 60 * 60 * 1000,
    timeout: opts.timeout ?? 60_000,
  });
  const status = doc.metadata?.statusCode;
  const requested = eligibilitySourceUrl(url);
  const reported = doc.metadata?.url ?? doc.metadata?.sourceURL;
  const captured = reported ? eligibilitySourceUrl(reported) : requested;
  // Don't attribute a redirected page to an unrelated organizer.
  const sameHost = requested && captured && new URL(requested).hostname === new URL(captured).hostname;
  const sourceUrl = sameHost && !doc.metadata?.error && (status === undefined || (status >= 200 && status < 300))
    ? captured
    : undefined;
  return { json: doc.json ?? null, markdown: doc.markdown ?? "", sourceUrl };
}
