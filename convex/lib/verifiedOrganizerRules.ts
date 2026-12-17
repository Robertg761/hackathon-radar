import type { EligibilityEvidence } from "./eligibilityEvidence";

// Human-checked against section 3 of the linked organizer pages on 2026-12-17.
// Use only for these two listings, until their verified submission deadlines.
const verified = {
  "cloud9.devpost.com": Date.UTC(2027, 0, 12, 19),
  "codegeist2026.devpost.com": Date.UTC(2026, 11, 22, 20),
} as const;

type Listing = { url?: string; regionsExcluded?: string[]; eligibilityEvidence?: EligibilityEvidence };

export function withVerifiedOrganizerRules<T extends Listing>(listing: T, now: number): T {
  if (!listing.url) return listing;
  let page: URL;
  try {
    page = new URL(listing.url);
  } catch {
    return listing;
  }
  if (page.protocol !== "https:" || page.username || page.password || page.port ||
      !["", "/", "/rules", "/rules/"].includes(page.pathname) ||
      !Object.hasOwn(verified, page.hostname)) return listing;
  if (now >= verified[page.hostname as keyof typeof verified]) return listing;
  const regionsExcluded = [...new Set([...(listing.regionsExcluded ?? []), "Quebec"])];
  return {
    ...listing,
    regionsExcluded,
    eligibilityEvidence: listing.eligibilityEvidence ?? {
      url: `https://${page.hostname}/rules`,
      text: "Individuals who are at least the age of majority where they reside as of the time of entry (“Eligible Individuals”);",
    },
  };
}
