// A source is one hackathon site. Adding a site means adding one file that
// exports a SourceDefinition and listing it in ./index.ts.

import type { Format, TriState } from "../lib/normalize";

/** One hackathon as read from a listing page, before merging. */
export type RawListing = {
  name: string;
  url: string;
  organizer?: string;
  tagline?: string;
  imageUrl?: string;
  startsAt?: number;
  endsAt?: number;
  deadlineAt?: number;
  prizeSummary?: string;
  prizeTotalUsd?: number;
  themes?: string[];
  format: Format;
  location?: string;
  requiredPlatform?: string;
  openEnded?: TriState;
  freeStack?: TriState;
  teamRules?: string;
  minAge?: number;
  regionsAllowed?: string[];
  regionsExcluded?: string[];
  eligibilityNotes?: string;
};

export type ListingPage = {
  url: string;
  /** Minimum hours between scrapes of this page. */
  everyHours: number;
  /** Milliseconds to wait for client-side rendering before capture. */
  waitFor?: number;
  /** Firecrawl timeout in ms for slow, heavy pages (default 60s). */
  timeout?: number;
};

export type SourceDefinition = {
  id: string;
  label: string;
  pages: ListingPage[];
  /** JSON schema Firecrawl uses to extract the listing page. */
  schema: Record<string, unknown>;
  prompt: string;
  /** Turn Firecrawl's extracted JSON into raw listings. */
  parse: (json: unknown, pageUrl: string) => RawListing[];
};
