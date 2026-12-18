import { describe, expect, it } from "vitest";
import {
  PICK_GOAL,
  PICK_OFFERS,
  offerFacts,
  pickerDecision,
  pickerOffers,
  prizeBand,
} from "../lib/picker";

const NOW = Date.UTC(2026, 11, 17, 12);
const DAY = 86_400_000;

type Row = Parameters<typeof pickerOffers>[0][number] & { location?: string };
const row = (id: string, score: number, rest: Partial<Row> = {}): Row => ({
  _id: id,
  score,
  themes: [],
  format: "online",
  canadaEligible: "yes",
  deadlineAt: NOW + 20 * DAY,
  ...rest,
});

describe("pickerOffers (a varied handful to pick from)", () => {
  // Eight near-identical AI hackathons outrank everything else.
  const sameAtTop = Array.from({ length: 8 }, (_, i) =>
    row(`ai${i}`, 150 - i, { themes: ["AI"], prizeTotalUsd: 10_000 }),
  );
  const others = [
    row("games", 100, { themes: ["Games"], prizeTotalUsd: 50_000 }),
    row("edu", 95, { themes: ["Education"], prizeTotalUsd: 500 }),
    row("web3", 90, { themes: ["Web3"], requiredPlatform: "Stellar" }),
    row("local", 40, { format: "in_person", location: "Waterloo, Ontario, CA" }),
  ];

  it("is not just the top six by score", () => {
    const ids = pickerOffers([...sameAtTop, ...others], NOW).map((h) => h._id);
    expect(ids).toHaveLength(PICK_OFFERS);
    expect(ids).not.toEqual(sameAtTop.slice(0, PICK_OFFERS).map((h) => h._id));
    expect(ids).toEqual(expect.arrayContaining(["ai0", "games", "edu", "web3", "local"]));
  });

  it("covers different themes, prize sizes and formats", () => {
    const offers = pickerOffers([...sameAtTop, ...others], NOW);
    expect(new Set(offers.flatMap((h) => h.themes)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(offers.map((h) => prizeBand(h.prizeTotalUsd))).size).toBeGreaterThanOrEqual(3);
    expect(new Set(offers.map((h) => h.format))).toEqual(new Set(["online", "in_person"]));
  });

  it("always includes the best match, and lists offers best fit first", () => {
    const offers = pickerOffers([...others, ...sameAtTop], NOW);
    expect(offers[0]._id).toBe("ai0");
    const scores = offers.map((h) => h.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it("reaches past the top of the list for a format it lacks", () => {
    const top = Array.from({ length: 30 }, (_, i) =>
      row(`o${i}`, 140 - i, { themes: [`Theme ${i}`] }),
    );
    const far = row("far", 5, { format: "in_person" });
    expect(pickerOffers([...top, far], NOW).map((h) => h._id)).toContain("far");
  });

  it("prefers the better fit among equally novel ones", () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`r${i}`, 100 - i));
    expect(pickerOffers(rows, NOW).map((h) => h._id)).toEqual(["r0", "r1", "r2", "r3", "r4", "r5"]);
  });

  it("leaves out what the visitor reacted to, cannot enter, or is closed", () => {
    const rows = [
      ...sameAtTop,
      row("liked", 200, { myStatus: "liked" }),
      row("closed", 200, { deadlineAt: NOW - 1 }),
      row("barred", 200, { eligible: "no" }),
      row("no-deadline", 60, { deadlineAt: undefined, themes: ["Open source"] }),
    ];
    const ids = pickerOffers(rows, NOW).map((h) => h._id);
    expect(ids).not.toContain("liked");
    expect(ids).not.toContain("closed");
    expect(ids).not.toContain("barred");
    expect(ids).toContain("no-deadline");
  });

  it("follows the visitor's own country over the stored answer", () => {
    const rows = [...sameAtTop, row("x", 300, { canadaEligible: "no", eligible: "yes" })];
    expect(pickerOffers(rows, NOW)[0]._id).toBe("x");
  });

  it("offers nothing when there is no real choice", () => {
    expect(pickerOffers(sameAtTop.slice(0, PICK_GOAL), NOW)).toEqual([]);
    expect(pickerOffers([], NOW)).toEqual([]);
    expect(pickerOffers(sameAtTop.slice(0, PICK_GOAL + 1), NOW)).toHaveLength(PICK_GOAL + 1);
  });

  it("gives the same answer whatever order the rows arrive in", () => {
    const rows = [...sameAtTop, ...others];
    expect(pickerOffers([...rows].reverse(), NOW)).toEqual(pickerOffers(rows, NOW));
  });
});

describe("pickerDecision (when the prompt is offered)", () => {
  const first = { settled: false, learning: true, reactions: 0, offers: 6 };

  it("offers it to a first-time visitor with matches to choose from", () => {
    expect(pickerDecision(first)).toBe("offer");
  });

  it("never comes back once finished or skipped", () => {
    expect(pickerDecision({ ...first, settled: true })).toBe("off");
  });

  it("is not for someone who has already liked, entered or dismissed something", () => {
    expect(pickerDecision({ ...first, reactions: 1 })).toBe("off");
  });

  it("is not offered when picks would teach nothing", () => {
    expect(pickerDecision({ ...first, learning: false })).toBe("off");
  });

  it("is not offered without a real choice", () => {
    expect(pickerDecision({ ...first, offers: PICK_GOAL })).toBe("off");
    expect(pickerDecision({ ...first, offers: 0 })).toBe("off");
  });

  it("waits while the page is still loading, rather than guessing", () => {
    expect(pickerDecision({ ...first, learning: undefined })).toBe("wait");
    expect(pickerDecision({ ...first, reactions: undefined })).toBe("wait");
    expect(pickerDecision({ ...first, offers: undefined })).toBe("wait");
    // What is already known to rule it out does not wait for the rest.
    expect(pickerDecision({ ...first, settled: true, offers: undefined })).toBe("off");
    expect(pickerDecision({ ...first, reactions: 2, offers: undefined })).toBe("off");
  });
});

describe("offerFacts", () => {
  it("says what sets an offer apart: theme, prize, format, time left", () => {
    expect(
      offerFacts(
        { themes: ["AI", "Agents"], prizeTotalUsd: 15_000, format: "online", deadlineAt: NOW + 15.5 * DAY },
        NOW,
      ),
    ).toEqual(["AI", "$15k", "Online", "15d left"]);
    expect(
      offerFacts(
        { themes: [], format: "in_person", location: "Waterloo, Ontario, CA", deadlineAt: NOW + 3_600_000 },
        NOW,
      ),
    ).toEqual(["In person, Waterloo", "Closes today"]);
    expect(offerFacts({ themes: [" "], prizeTotalUsd: 500, format: "unknown" }, NOW)).toEqual(["$500"]);
    expect(offerFacts({ themes: [], prizeTotalUsd: 1_200_000, format: "hybrid" }, NOW)).toEqual(["$1.2M", "Hybrid"]);
  });

  it("leaves the countdown out until the clock is known", () => {
    expect(offerFacts({ themes: [], format: "online", deadlineAt: NOW + DAY }, 0)).toEqual(["Online"]);
  });
});
