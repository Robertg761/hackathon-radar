import { describe, expect, it } from "vitest";
import { eligibilityForVisitor } from "../convex/lib/eligibility";
import { rankPublicStatusMatches } from "../convex/lib/publicStatus";
import { withVerifiedOrganizerRules } from "../convex/lib/verifiedOrganizerRules";

const now = Date.UTC(2026, 11, 17);
const cloud9 = "https://cloud9.devpost.com";
const codegeist = "https://codegeist2026.devpost.com/";
const listing = (url: string) => ({
  url, name: "Example", sources: [{ site: "devpost" }],
  format: "online" as const, canadaEligible: "yes" as const,
  openEnded: "yes" as const, freeStack: "yes" as const, regionsAllowed: ["All countries"],
  eligibilityEvidence: undefined as {url: string; text: string} | undefined,
});

describe("verified organizer examples", () => {
  it.each([cloud9, codegeist])("corrects incomplete cached rules for %s", (url) => {
    const row = withVerifiedOrganizerRules({ ...listing(url), regionsExcluded: [] }, now);
    expect(row.regionsExcluded).toContain("Quebec");
    expect(row.eligibilityEvidence?.url).toBe(new URL("/rules", url).href);
    expect(eligibilityForVisitor(row, "Canada")).toBe("unknown");
    const publicRow = rankPublicStatusMatches([listing(url)], now)[0];
    expect(publicRow.canadaEligible).toBe("unknown");
    expect(publicRow.scoreReasons).toContainEqual({ label: "Province restriction: Quebec excluded", points: -5 });
    expect(publicRow).not.toHaveProperty("eligibilityEvidence");
  });

  it("leaves unknown pages and expired entries untouched", () => {
    for (const url of ["https://cloud9.devpost.com.example.org/", cloud9 + "/other", "https://x@y.devpost.com/"]) {
      const row = listing(url);
      expect(withVerifiedOrganizerRules(row, now)).toBe(row);
    }
    const row = listing(codegeist);
    expect(withVerifiedOrganizerRules(row, Date.UTC(2026, 11, 22, 20))).toBe(row);
  });

  it("preserves independently ingested evidence and explicit nationwide exclusions", () => {
    const row = {
      ...listing(cloud9), regionsExcluded: ["Canada"],
      eligibilityEvidence: { url: cloud9 + "/rules", text: "Existing excerpt" },
    };
    const enriched = withVerifiedOrganizerRules(row, now);
    expect(enriched.eligibilityEvidence).toBe(row.eligibilityEvidence);
    expect(eligibilityForVisitor(enriched, "Canada")).toBe("no");
  });
});
