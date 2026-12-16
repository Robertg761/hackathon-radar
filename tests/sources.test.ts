import { describe, expect, it } from "vitest";
import { genericSource } from "../convex/sources/generic";

describe("genericSource.parse", () => {
  const src = genericSource({
    id: "x",
    label: "X",
    url: "https://x.test/list",
    baseUrl: "https://x.test",
    everyHours: 24,
  });

  it("keeps hackathons, drops meetups, resolves relative links", () => {
    const rows = src.parse(
      {
        hackathons: [
          { name: "Build Week", url: "/e/build-week?ref=1", location: "Online", prizeText: "$5,000", submissionDeadline: "2027-01-10", isHackathon: true },
          { name: "Coffee Meetup", url: "/e/coffee", isHackathon: false },
        ],
      },
      "https://x.test/list",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].url).toBe("https://x.test/e/build-week");
    expect(rows[0].format).toBe("online");
    expect(rows[0].prizeTotalUsd).toBe(5000);
    expect(new Date(rows[0].deadlineAt!).toISOString()).toBe("2027-01-10T23:59:00.000Z");
  });

  it("survives empty or malformed extraction", () => {
    expect(src.parse(null, "")).toEqual([]);
    expect(src.parse({ hackathons: [{ name: "No url" }] }, "")).toEqual([]);
  });
});
