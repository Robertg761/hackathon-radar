// Pure helpers that turn messy scraped values into clean, comparable fields.
// No Convex imports here so the logic is easy to unit test.

import { eligibilityFor } from "./eligibility";

const STOP_WORDS = new Set([
  "hackathon",
  "hack",
  "the",
  "a",
  "an",
  "online",
  "virtual",
  "global",
  "edition",
  "challenge",
]);

/** Stable key used to merge the same hackathon found on different sites. */
export function dedupeKey(name: string): string {
  const words = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !STOP_WORDS.has(w))
    // Drop years so "Foo Hack 2026" and "Foo Hack" merge.
    .filter((w) => !/^20\d\d$/.test(w));
  return words.join("-") || name.toLowerCase().trim();
}

/** Canonical URL: lower-case host, no query string, hash, or trailing slash. */
export function canonicalUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    u.search = "";
    u.hostname = u.hostname.toLowerCase();
    return u.toString().replace(/\/$/, "");
  } catch {
    return raw.trim();
  }
}

const CURRENCY_TO_USD: Record<string, number> = {
  $: 1,
  usd: 1,
  "us$": 1,
  "€": 1.08,
  eur: 1.08,
  "£": 1.27,
  gbp: 1.27,
  cad: 0.73,
  "ca$": 0.73,
  "c$": 0.73,
  "₹": 0.012,
  inr: 0.012,
  aud: 0.66,
  "a$": 0.66,
};

/**
 * Best-effort USD estimate from text such as "$10,000 in prizes",
 * "€5k", or "CA$2,500". Returns undefined when no money amount is present.
 */
export function parsePrizeUsd(text: string | undefined | null): number | undefined {
  if (!text) return undefined;
  const re =
    /(us\$|ca\$|c\$|a\$|\$|€|£|₹|usd|eur|gbp|cad|inr|aud)?\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|thousand|million)?\s?(usd|eur|gbp|cad|inr|aud)?/gi;
  let best: number | undefined;
  for (const m of text.matchAll(re)) {
    const cur = (m[1] ?? m[4] ?? "").toLowerCase();
    if (!cur) continue; // bare numbers are usually participant counts
    let n = Number(m[2].replace(/,/g, ""));
    const mult = (m[3] ?? "").toLowerCase();
    if (mult === "k" || mult === "thousand") n *= 1_000;
    if (mult === "m" || mult === "million") n *= 1_000_000;
    const usd = n * (CURRENCY_TO_USD[cur] ?? 1);
    if (!Number.isFinite(usd)) continue;
    best = Math.max(best ?? 0, usd);
  }
  return best === undefined ? undefined : Math.round(best);
}

/** Parse an ISO-ish date string to epoch ms, or undefined. */
export function parseDate(text: string | undefined | null): number | undefined {
  if (!text) return undefined;
  const t = Date.parse(text);
  return Number.isNaN(t) ? undefined : t;
}

export type Format = "online" | "in_person" | "hybrid" | "unknown";

export function parseFormat(text: string | undefined | null): Format {
  const s = (text ?? "").toLowerCase();
  if (!s) return "unknown";
  if (s.includes("hybrid")) return "hybrid";
  if (/(online|virtual|remote)/.test(s)) return "online";
  if (/(in[- ]person|on[- ]site|venue)/.test(s)) return "in_person";
  // A concrete place name with no online marker means in person.
  return s.trim().length > 0 ? "in_person" : "unknown";
}

export type TriState = "yes" | "no" | "unknown";

/**
 * Decide whether someone in Canada can enter, from allowed / excluded region
 * lists plus any free-text eligibility notes. This is what is stored on each
 * listing as `canadaEligible`; other countries are answered at read time by
 * the same function (see ./eligibility.ts).
 */
export function canadaEligibility(input: {
  regionsAllowed?: string[];
  regionsExcluded?: string[];
  notes?: string;
}): TriState {
  return eligibilityFor("Canada", {
    regionsAllowed: input.regionsAllowed,
    regionsExcluded: input.regionsExcluded,
    notes: input.notes,
  });
}

/** Cheap stable hash for cache keys (FNV-1a, hex). */
export function hashString(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
