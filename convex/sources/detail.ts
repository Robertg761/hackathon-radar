// Detail-page enrichment: one schema for every site's hackathon page, used to
// fill in eligibility, platform lock-in, stack cost and team rules.

import { verifyEligibilityExcerpt, type EligibilityEvidence } from "../lib/eligibilityEvidence";
import { parseDate, parseFormat, parsePrizeUsd, type TriState } from "../lib/normalize";
import type { RawListing } from "./types";

export const DETAIL_PROMPT =
  "Read this hackathon's page and rules. Report who can enter (allowed and excluded countries/regions, minimum age), whether entrants must build on a specific sponsor product or platform (versus any stack with an optional theme), whether the required tools cost money, solo/team rules, online vs in person, dates as ISO 8601, and the total prize pool text including currency. Preserve the scope of a geographic exclusion: list the named province or state, not its country, unless the country itself is excluded. For eligibilityExcerpt, copy short consecutive full lines (or a whole paragraph) that state eligibility exactly as written on this page. Prefer age, geographic exclusions and other participation limits. Keep the original words, capitalization and punctuation, even if they are unusual. Do not summarize, combine non-consecutive lines, use ellipses, or infer missing rules. Omit if there is no clear organizer eligibility wording of 400 characters or less.";

export const DETAIL_SCHEMA = {
  type: "object",
  properties: {
    organizer: { type: "string" },
    tagline: { type: "string" },
    location: { type: "string", description: "'Online', 'Hybrid', or the city/venue" },
    startDate: { type: "string" },
    submissionDeadline: { type: "string" },
    endDate: { type: "string" },
    prizeText: { type: "string" },
    themes: { type: "array", items: { type: "string" } },
    requiredPlatform: {
      type: "string",
      description:
        "Sponsor product/platform entrants MUST build on. Empty string if any stack is allowed.",
    },
    openEnded: { type: "boolean", description: "True if any project/stack is allowed, even with a theme" },
    requiresPaidTools: { type: "boolean", description: "True if required tools need payment" },
    teamRules: { type: "string", description: "e.g. 'Solo or teams up to 4'" },
    minAge: { type: "number" },
    regionsAllowed: { type: "array", items: { type: "string" } },
    regionsExcluded: { type: "array", items: { type: "string" } },
    eligibilityNotes: { type: "string", description: "Short eligibility summary" },
    eligibilityExcerpt: {
      type: "string",
      description: "Verbatim eligibility wording on this page, copied from consecutive full lines without bullet markers, at most 400 characters. Omit if unavailable.",
    },
  },
} as const;

type DetailJson = {
  organizer?: string;
  tagline?: string;
  location?: string;
  startDate?: string;
  submissionDeadline?: string;
  endDate?: string;
  prizeText?: string;
  themes?: string[];
  requiredPlatform?: string;
  openEnded?: boolean;
  requiresPaidTools?: boolean;
  teamRules?: string;
  minAge?: number;
  regionsAllowed?: string[];
  regionsExcluded?: string[];
  eligibilityNotes?: string;
  eligibilityExcerpt?: unknown;
};

const tri = (b: boolean | undefined): TriState =>
  b === undefined || b === null ? "unknown" : b ? "yes" : "no";

/** Fields from a detail page. Only defined values overwrite listing data. */
export function parseDetail(
  json: unknown,
  markdown = "",
  sourceUrl?: string,
): Partial<RawListing> & { eligibilityEvidence?: EligibilityEvidence } {
  const d = (json ?? {}) as DetailJson;
  const platform = d.requiredPlatform?.trim();
  const out: Partial<RawListing> & { eligibilityEvidence?: EligibilityEvidence } = {
    organizer: d.organizer?.trim() || undefined,
    tagline: d.tagline?.trim() || undefined,
    location: d.location?.trim() || undefined,
    format: d.location ? parseFormat(d.location) : undefined,
    startsAt: parseDate(d.startDate),
    deadlineAt: parseDate(d.submissionDeadline),
    endsAt: parseDate(d.endDate),
    prizeSummary: d.prizeText?.trim() || undefined,
    prizeTotalUsd: parsePrizeUsd(d.prizeText),
    themes: d.themes?.length ? d.themes.slice(0, 8) : undefined,
    requiredPlatform: platform && !/^(none|n\/a|any)$/i.test(platform) ? platform : undefined,
    openEnded: tri(d.openEnded),
    freeStack: d.requiresPaidTools === undefined ? "unknown" : d.requiresPaidTools ? "no" : "yes",
    teamRules: d.teamRules?.trim() || undefined,
    minAge: typeof d.minAge === "number" && d.minAge > 0 ? d.minAge : undefined,
    regionsAllowed: d.regionsAllowed?.filter(Boolean),
    regionsExcluded: d.regionsExcluded?.filter(Boolean),
    eligibilityNotes: d.eligibilityNotes?.trim() || undefined,
    eligibilityEvidence: verifyEligibilityExcerpt(d.eligibilityExcerpt, markdown, sourceUrl),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}
