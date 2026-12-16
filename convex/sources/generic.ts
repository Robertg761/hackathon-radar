// A config-only source: any page that lists hackathons. Firecrawl's JSON
// extraction does the reading, so a new site is one entry in ./index.ts.

import { canonicalUrl, parseDate, parseFormat, parsePrizeUsd } from "../lib/normalize";
import type { RawListing, SourceDefinition } from "./types";

type Card = {
  name?: string;
  url?: string;
  organizer?: string;
  tagline?: string;
  imageUrl?: string;
  location?: string;
  startDate?: string;
  submissionDeadline?: string;
  prizeText?: string;
  themes?: string[];
  isHackathon?: boolean;
};

const SCHEMA = {
  type: "object",
  properties: {
    hackathons: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          url: { type: "string", description: "Absolute URL of the event's own page" },
          organizer: { type: "string" },
          tagline: { type: "string" },
          imageUrl: { type: "string" },
          location: { type: "string", description: "'Online', 'Hybrid', or the city/venue" },
          startDate: { type: "string", description: "ISO 8601 date" },
          submissionDeadline: {
            type: "string",
            description: "ISO 8601 date when submissions close (or the event's end date)",
          },
          prizeText: { type: "string", description: "Total prizes with currency, if shown" },
          themes: { type: "array", items: { type: "string" } },
          isHackathon: {
            type: "boolean",
            description: "True only if people build and submit projects (not a talk, meetup or demo night)",
          },
        },
        required: ["name", "url"],
      },
    },
  },
  required: ["hackathons"],
};

export function genericSource(opts: {
  id: string;
  label: string;
  url: string;
  baseUrl: string;
  everyHours: number;
  waitFor?: number;
  /** Extra hint for the extractor about this page's layout. */
  hint?: string;
}): SourceDefinition {
  return {
    id: opts.id,
    label: opts.label,
    pages: [{ url: opts.url, everyHours: opts.everyHours, waitFor: opts.waitFor ?? 3000 }],
    schema: SCHEMA,
    prompt: [
      `Extract every upcoming or open hackathon listed on this ${opts.label} page.`,
      "Only include real hackathons where people build and submit projects; set isHackathon false for talks, meetups, demo nights and workshops.",
      `Today is ${new Date().toISOString().slice(0, 10)}. Convert dates to ISO 8601 (YYYY-MM-DD) with the correct year.`,
      "Use the absolute URL of each event's own page. Keep prize text exactly as shown, including currency.",
      opts.hint,
    ]
      .filter(Boolean)
      .join(" "),
    parse(json) {
      const cards = ((json as { hackathons?: Card[] })?.hackathons ?? []).filter(
        (c) => c?.name && c?.url && c.isHackathon !== false,
      );
      return cards.flatMap((c): RawListing[] => {
        let url: string;
        try {
          url = canonicalUrl(new URL(c.url!, opts.baseUrl).toString());
        } catch {
          return [];
        }
        const deadline = parseDate(c.submissionDeadline);
        return [
          {
            name: c.name!.trim(),
            url,
            organizer: c.organizer?.trim() || undefined,
            tagline: c.tagline?.trim() || undefined,
            imageUrl: c.imageUrl || undefined,
            location: c.location?.trim() || undefined,
            format: parseFormat(c.location),
            startsAt: parseDate(c.startDate),
            deadlineAt: deadline === undefined ? undefined : endOfDayIfBare(deadline),
            prizeSummary: c.prizeText?.trim() || undefined,
            prizeTotalUsd: parsePrizeUsd(c.prizeText),
            themes: (c.themes ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 8),
          },
        ];
      });
    },
  };
}

function endOfDayIfBare(t: number) {
  const d = new Date(t);
  return d.getUTCHours() === 0 && d.getUTCMinutes() === 0 ? t + 86_400_000 - 60_000 : t;
}
