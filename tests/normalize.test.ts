import { describe, expect, it } from "vitest";
import {
  canadaEligibility,
  dedupeKey,
  parseFormat,
  parsePrizeUsd,
} from "../convex/lib/normalize";

describe("dedupeKey", () => {
  it("merges the same hackathon across sites", () => {
    expect(dedupeKey("Build Break Hackathon 2026")).toBe(dedupeKey("build-break"));
    expect(dedupeKey("AI Agents Hack: Global Edition")).toBe(dedupeKey("AI Agents"));
  });
  it("keeps different hackathons apart", () => {
    expect(dedupeKey("Climate Hack")).not.toBe(dedupeKey("Health Hack"));
  });
});

describe("parsePrizeUsd", () => {
  it("reads common prize formats", () => {
    expect(parsePrizeUsd("$10,000 in prizes")).toBe(10000);
    expect(parsePrizeUsd("€5k")).toBe(5400);
    expect(parsePrizeUsd("CA$2,500 cash")).toBe(1825);
    expect(parsePrizeUsd("$1.5M prize pool")).toBe(1500000);
  });
  it("ignores bare numbers like participant counts", () => {
    expect(parsePrizeUsd("1,234 participants")).toBeUndefined();
    expect(parsePrizeUsd(undefined)).toBeUndefined();
  });
});

describe("parseFormat", () => {
  it("classifies location text", () => {
    expect(parseFormat("Online")).toBe("online");
    expect(parseFormat("Hybrid: Toronto + online")).toBe("hybrid");
    expect(parseFormat("San Francisco, CA")).toBe("in_person");
    expect(parseFormat("")).toBe("unknown");
  });
});

describe("canadaEligibility", () => {
  it("handles allow and deny lists", () => {
    expect(canadaEligibility({ regionsExcluded: ["Quebec", "Cuba"] })).toBe("unknown");
    expect(canadaEligibility({ regionsAllowed: ["Worldwide"] })).toBe("yes");
    expect(canadaEligibility({ regionsAllowed: ["United States"] })).toBe("no");
    expect(canadaEligibility({ notes: "Open to US residents only" })).toBe("no");
    expect(canadaEligibility({})).toBe("unknown");
  });
});

import { isInCanada } from "../convex/sources/mlh";

describe("isInCanada (MLH locations)", () => {
  it("reads the trailing country code", () => {
    expect(isInCanada("Toronto, Ontario, CA")).toBe(true);
    expect(isInCanada("Isla Vista, CA, US")).toBe(false);
    expect(isInCanada("Rajpura, Punjab, IN")).toBe(false);
  });
});
