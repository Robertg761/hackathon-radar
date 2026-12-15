import { canonicalUrl, parseDate, parseFormat } from "../lib/normalize";
import type { RawListing, SourceDefinition } from "./types";

type MlhCard = {
  name?: string;
  url?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  format?: string;
  imageUrl?: string;
  tags?: string[];
};

/** MLH season pages run August to July, named after the year they end in. */
function seasonYear(now = new Date()) {
  return now.getUTCMonth() >= 7 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
}

const season = seasonYear();

export const mlh: SourceDefinition = {
  id: "mlh",
  label: "MLH",
  pages: [
    {
      url: `https://www.mlh.com/seasons/${season}/events`,
      // MLH events are mostly in person and change slowly; refresh every 3 days.
      everyHours: 72,
      // The season page is long and slow to render.
      timeout: 150_000,
    },
  ],
  prompt: `Extract every upcoming hackathon on this Major League Hacking season page (the season runs August ${season - 1} to July ${season}). Convert dates to ISO 8601 (YYYY-MM-DD) with the correct year. Use the event's own website link as url, without tracking parameters. format is "In-Person", "Digital" or "Hybrid" as shown.`,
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
            startDate: { type: "string" },
            endDate: { type: "string" },
            location: { type: "string", description: "City, region, country" },
            format: { type: "string", description: "In-Person, Digital or Hybrid" },
            imageUrl: { type: "string" },
            tags: { type: "array", items: { type: "string" } },
          },
          required: ["name", "url"],
        },
      },
    },
    required: ["hackathons"],
  },
  parse(json) {
    const cards = ((json as { hackathons?: MlhCard[] })?.hackathons ?? []).filter(
      (c) => c?.name && c?.url,
    );
    return cards.map((c): RawListing => {
      const fmt = /digital|online/i.test(c.format ?? "")
        ? "online"
        : /hybrid/i.test(c.format ?? "")
          ? "hybrid"
          : c.format
            ? "in_person"
            : parseFormat(c.location);
      const endsAt = parseDate(c.endDate);
      return {
        name: c.name!.trim(),
        url: canonicalUrl(c.url!),
        organizer: "MLH member event",
        imageUrl: c.imageUrl || undefined,
        location: c.location?.trim() || undefined,
        format: fmt,
        startsAt: parseDate(c.startDate),
        endsAt,
        // Weekend hackathons: submissions close when the event ends.
        deadlineAt: endsAt === undefined ? undefined : endsAt + 24 * 60 * 60 * 1000 - 60 * 1000,
        themes: (c.tags ?? []).filter((t) => !/in-person|digital|hybrid/i.test(t)).slice(0, 6),
        // An in-person event in Canada is open to people in Canada.
        // MLH writes the country last ("Toronto, Ontario, CA"); "Isla Vista, CA, US" is California.
        regionsAllowed: isInCanada(c.location) ? ["Canada"] : undefined,
      };
    });
  },
};

export function isInCanada(location: string | undefined) {
  return /(,\s*CA\s*$)|\bCanada\b/i.test(location ?? "");
}
