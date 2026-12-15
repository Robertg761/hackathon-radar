import { canonicalUrl, parseDate, parseFormat, parsePrizeUsd } from "../lib/normalize";
import type { RawListing, SourceDefinition } from "./types";

type DevpostCard = {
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
};

export const devpost: SourceDefinition = {
  id: "devpost",
  label: "Devpost",
  pages: [
    {
      // Newest open online hackathons first.
      url: "https://devpost.com/hackathons?challenge_type[]=online&open_to[]=public&status[]=upcoming&status[]=open&order_by=recently-added",
      everyHours: 12,
      waitFor: 2500,
    },
    {
      // Biggest prize pools, refreshed less often.
      url: "https://devpost.com/hackathons?challenge_type[]=online&open_to[]=public&status[]=upcoming&status[]=open&order_by=prize-amount",
      everyHours: 48,
      waitFor: 2500,
    },
  ],
  prompt:
    "Extract every hackathon card on this Devpost listing page. For dates, convert the shown submission period to ISO 8601 dates (YYYY-MM-DD); the end of the period is the submission deadline. Use the full absolute URL of each hackathon page. Keep the prize text exactly as shown, including currency.",
  schema: {
    type: "object",
    properties: {
      hackathons: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            url: { type: "string" },
            organizer: { type: "string", description: "Host or managing organization" },
            tagline: { type: "string" },
            imageUrl: { type: "string" },
            location: { type: "string", description: "'Online' or the city/venue" },
            startDate: { type: "string", description: "ISO 8601 start of submission period" },
            submissionDeadline: { type: "string", description: "ISO 8601 end of submission period" },
            prizeText: { type: "string", description: "Total prize text, e.g. '$10,000 in prizes'" },
            themes: { type: "array", items: { type: "string" } },
          },
          required: ["name", "url"],
        },
      },
    },
    required: ["hackathons"],
  },
  parse(json) {
    const cards = ((json as { hackathons?: DevpostCard[] })?.hackathons ?? []).filter(
      (c) => c?.name && c?.url,
    );
    return cards.map(
      (c): RawListing => ({
        name: c.name!.trim(),
        url: canonicalUrl(new URL(c.url!, "https://devpost.com").toString()),
        organizer: c.organizer?.trim() || undefined,
        tagline: c.tagline?.trim() || undefined,
        imageUrl: c.imageUrl || undefined,
        location: c.location?.trim() || undefined,
        format: parseFormat(c.location),
        startsAt: parseDate(c.startDate),
        // Devpost deadlines are end of day; treat a bare date as 23:59 UTC.
        deadlineAt: endOfDay(parseDate(c.submissionDeadline)),
        prizeSummary: c.prizeText?.trim() || undefined,
        prizeTotalUsd: parsePrizeUsd(c.prizeText),
        themes: (c.themes ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 8),
      }),
    );
  },
};

function endOfDay(t: number | undefined) {
  if (t === undefined) return undefined;
  const d = new Date(t);
  if (d.getUTCHours() === 0 && d.getUTCMinutes() === 0) {
    return t + 24 * 60 * 60 * 1000 - 60 * 1000;
  }
  return t;
}
