import { describe, expect, it } from "vitest";
import { buildIcs } from "../convex/lib/ics";
import {
  DEFAULT_PREFERENCES,
  buildTimeLabel,
  scoreHackathon,
  type Scorable,
} from "../convex/lib/scoring";

const NOW = Date.UTC(2026, 11, 15);
const DAY = 86_400_000;

const base: Scorable = {
  format: "online",
  canadaEligible: "yes",
  openEnded: "yes",
  freeStack: "yes",
  prizeTotalUsd: 10_000,
  deadlineAt: NOW + 20 * DAY,
};

describe("scoreHackathon", () => {
  it("ranks an ideal hackathon above a locked-in, in-person one", () => {
    const good = scoreHackathon(base, DEFAULT_PREFERENCES, NOW);
    const bad = scoreHackathon(
      { ...base, format: "in_person", requiredPlatform: "AcmeCloud", openEnded: "no" },
      DEFAULT_PREFERENCES,
      NOW,
    );
    expect(good.score).toBeGreaterThan(bad.score);
    expect(bad.reasons.map((r) => r.label)).toContain("Must build on AcmeCloud");
  });

  it("explains every point", () => {
    const { score, reasons } = scoreHackathon(base, DEFAULT_PREFERENCES, NOW);
    expect(score).toBe(50 + reasons.reduce((s, r) => s + r.points, 0));
    expect(reasons.find((r) => r.label === "$10k in prizes")?.points).toBe(20);
  });

  it("pushes closed or ineligible hackathons to the bottom", () => {
    const closed = scoreHackathon({ ...base, deadlineAt: NOW - DAY }, DEFAULT_PREFERENCES, NOW);
    const ineligible = scoreHackathon({ ...base, canadaEligible: "no" }, DEFAULT_PREFERENCES, NOW);
    expect(closed.score).toBeLessThan(0);
    expect(ineligible.score).toBeLessThan(50);
  });

  it("penalises too little time to build", () => {
    const rushed = scoreHackathon({ ...base, deadlineAt: NOW + 2 * DAY }, DEFAULT_PREFERENCES, NOW);
    expect(rushed.reasons.some((r) => r.label.startsWith("Only 2 days"))).toBe(true);
  });

  it("words the time left correctly for one day and for under a day", () => {
    const label = (days: number, minBuildDays = 5) =>
      scoreHackathon(
        { ...base, deadlineAt: NOW + days * DAY },
        { ...DEFAULT_PREFERENCES, minBuildDays },
        NOW,
      ).reasons.find((r) => /build/.test(r.label))?.label;
    expect(label(1.5)).toBe("Only 1 day left to build");
    expect(label(0.4)).toBe("Less than a day left to build");
    expect(label(3.9)).toBe("Only 3 days left to build");
    expect(label(1.2, 1)).toBe("1 day to build");
    expect(label(0.5, 0)).toBe("Less than a day to build");
    expect(label(20)).toBe("20 days to build");
  });

  it("never writes '1 days' or '0 days'", () => {
    for (const short of [true, false]) {
      for (const d of [0, 0.99, 1, 1.99, 2, 30]) {
        expect(buildTimeLabel(d, short)).not.toMatch(/\b[01] days\b/);
      }
    }
  });

  it("applies learned taste from Supermemory", () => {
    const plain = scoreHackathon(base, DEFAULT_PREFERENCES, NOW);
    const liked = scoreHackathon(
      { ...base, tasteBoost: 12, tasteReason: "Similar to one you liked" },
      DEFAULT_PREFERENCES,
      NOW,
    );
    expect(liked.score - plain.score).toBe(12);
  });
});

import { fitSummary } from "../convex/lib/fit";

describe("fitSummary", () => {
  it("leads with the strongest reasons and calls out deal-breakers", () => {
    const { score, reasons } = scoreHackathon(
      { ...base, format: "in_person", tasteBoost: 10, tasteReason: "Similar to one you liked: X" },
      DEFAULT_PREFERENCES,
      NOW,
    );
    const f = fitSummary(score, reasons);
    expect(f.pros[0]).toBe("$10k in prizes");
    expect(f.cons).toContain("in person only");
    expect(f.taste).toEqual({ text: "Similar to one you liked: X", positive: true });
  });
});

describe("buildIcs", () => {
  it("emits one event per deadline with escaped text and CRLF", () => {
    const ics = buildIcs(
      [
        { id: "a", name: "Big, Hack; 2026", url: "https://x.dev/a", deadlineAt: Date.UTC(2026, 11, 20, 7, 59) },
        { id: "b", name: "No deadline", url: "https://x.dev/b" },
      ],
      "Test",
      Date.UTC(2026, 11, 16),
    );
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain("SUMMARY:Deadline: Big\\, Hack\; 2026");
    expect(ics).toContain("DTEND:20261220T075900Z");
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });
});
