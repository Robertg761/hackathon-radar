import { describe, expect, it } from "vitest";
import { rankPublicStatusMatches } from "../convex/lib/publicStatus";

const now = Date.UTC(2026,11,17);
const row = {
  name: "Example",
  sources: [{ site: "sample" }],
  format: "online",
  canadaEligible: "yes",
  openEnded: "yes",
  freeStack: "yes",
  deadlineAt: now + 20 * 86400_000,
} as const;

describe("public status ranking", () => {
  it("omits stored scores and reaction-derived reasons", () => {
    const stale = { ...row, score: 9999, tasteBoost: 42,
      tasteReason: "Synthetic reaction", scoreReasons: [{ label: "Synthetic reaction", points: 42 }] };
    expect(rankPublicStatusMatches([stale], now)).toEqual(rankPublicStatusMatches([row], now));
  });
  it("orders by visitor-neutral scores and excludes closed rows", () => {
    const rows = [{ ...row, name: "Locked", requiredPlatform: "Example Platform", score: 9999 },
      { ...row, name: "Open", score: -9999 }, { ...row, name: "Closed", deadlineAt: now }];
    expect(rankPublicStatusMatches(rows, now).map((h) => h.name)).toEqual(["Open", "Locked"]);
  });
});
