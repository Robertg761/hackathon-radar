import { v } from "convex/values";
import { eligibilityEvidence, format, triState } from "../schema";

/** Validator for sources/types.ts RawListing (all optional for enrichment patches). */
export const rawListingFields = {
  name: v.string(),
  url: v.string(),
  organizer: v.optional(v.string()),
  tagline: v.optional(v.string()),
  imageUrl: v.optional(v.string()),
  startsAt: v.optional(v.number()),
  endsAt: v.optional(v.number()),
  deadlineAt: v.optional(v.number()),
  prizeSummary: v.optional(v.string()),
  prizeTotalUsd: v.optional(v.number()),
  themes: v.optional(v.array(v.string())),
  format: format,
  location: v.optional(v.string()),
  requiredPlatform: v.optional(v.string()),
  openEnded: v.optional(triState),
  freeStack: v.optional(triState),
  teamRules: v.optional(v.string()),
  minAge: v.optional(v.number()),
  regionsAllowed: v.optional(v.array(v.string())),
  regionsExcluded: v.optional(v.array(v.string())),
  eligibilityNotes: v.optional(v.string()),
};

export const rawListing = v.object(rawListingFields);
export const rawListingPatch = v.object({
  ...rawListingFields,
  name: v.optional(v.string()),
  url: v.optional(v.string()),
  format: v.optional(format),
  eligibilityEvidence: v.optional(eligibilityEvidence),
});
