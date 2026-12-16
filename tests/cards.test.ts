import { describe, expect, it } from "vitest";
import { cardTags, sortRows } from "../lib/cards";

const base = {
  format: "online",
  canadaEligible: "yes",
  openEnded: "yes",
  themes: [] as string[],
};

describe("cardTags", () => {
  it("never shows the same tag twice", () => {
    const labels = cardTags({
      ...base,
      themes: ["AI", "Open-ended", "open ended", "ai", "Online", "Web"],
    }).map((t) => t.label);
    expect(labels).toEqual([
      "Online",
      "Open to Canada",
      "Open-ended",
      "AI",
      "Web",
    ]);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("drops themes that only echo a status tag", () => {
    const labels = cardTags({
      ...base,
      themes: ["Open", "Virtual", "Games"],
    }).map((t) => t.label);
    expect(labels).toEqual(["Online", "Open to Canada", "Open-ended", "Games"]);
  });

  it("keeps 'Open' as a theme when the card is not open-ended", () => {
    const labels = cardTags({
      ...base,
      openEnded: "no",
      requiredPlatform: "Stellar",
      themes: ["Open"],
    }).map((t) => t.label);
    expect(labels).toContain("Requires Stellar");
    expect(labels).toContain("Open");
  });

  it("caps themes after removing duplicates", () => {
    const tags = cardTags({ ...base, themes: ["A", "a", "B", "C", "D"] }, 3);
    expect(tags.filter((t) => t.tone === "theme").map((t) => t.label)).toEqual([
      "A",
      "B",
      "C",
    ]);
  });

  it("labels in-person events with their location", () => {
    const [first] = cardTags({
      ...base,
      format: "in_person",
      location: "Springfield",
      canadaEligible: "unknown",
      openEnded: "unknown",
    });
    expect(first).toEqual({ label: "In person · Springfield", tone: "bad" });
  });
});

describe("sortRows", () => {
  const rows = [
    { id: "a", score: 90, deadlineAt: 300, prizeTotalUsd: 500, firstSeenAt: 1 },
    {
      id: "b",
      score: 140,
      deadlineAt: 100,
      prizeTotalUsd: undefined,
      firstSeenAt: 3,
    },
    {
      id: "c",
      score: 120,
      deadlineAt: undefined,
      prizeTotalUsd: 9000,
      firstSeenAt: 2,
    },
    {
      id: "d",
      score: 60,
      deadlineAt: 100,
      prizeTotalUsd: 9000,
      firstSeenAt: 3,
    },
  ];
  const ids = (sort: Parameters<typeof sortRows>[1]) =>
    sortRows(rows, sort).map((r) => r.id);

  it("sorts by fit", () => {
    expect(ids("fit")).toEqual(["b", "c", "a", "d"]);
  });

  it("sorts by deadline, unknown deadlines last, ties by fit", () => {
    expect(ids("deadline")).toEqual(["b", "d", "a", "c"]);
  });

  it("sorts by prize, unlisted prizes last, ties by fit", () => {
    expect(ids("prize")).toEqual(["c", "d", "a", "b"]);
  });

  it("sorts by newest found, ties by fit", () => {
    expect(ids("newest")).toEqual(["b", "d", "c", "a"]);
  });

  it("does not mutate its input", () => {
    const before = rows.map((r) => r.id);
    sortRows(rows, "prize");
    expect(rows.map((r) => r.id)).toEqual(before);
  });
});
