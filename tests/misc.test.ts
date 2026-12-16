import { describe, expect, it } from "vitest";
import { fitLevel } from "../convex/lib/fit";
import { buildIcs } from "../convex/lib/ics";
import { checkVisitorId } from "../convex/lib/visitor";
import { isInCanada } from "../convex/sources/mlh";

describe("fitLevel", () => {
  it("maps scores to the card verdict bands", () => {
    expect(fitLevel(150)).toBe("great");
    expect(fitLevel(110)).toBe("great");
    expect(fitLevel(109)).toBe("good");
    expect(fitLevel(40)).toBe("maybe");
    expect(fitLevel(-20)).toBe("poor");
  });
});

describe("checkVisitorId", () => {
  it("accepts browser UUIDs and rejects anything else", () => {
    expect(checkVisitorId("3f2b6c1e-8d4a-4f7b-9a10-2c5e7d9b1a33")).toBeTruthy();
    expect(() => checkVisitorId("short")).toThrow();
    expect(() => checkVisitorId("has spaces in it!")).toThrow();
    expect(() => checkVisitorId("x".repeat(65))).toThrow();
  });
});

describe("isInCanada", () => {
  it("recognizes MLH-style Canadian locations", () => {
    expect(isInCanada("Toronto, ON, CA")).toBe(true);
    expect(isInCanada("Montreal, Canada")).toBe(true);
    expect(isInCanada("Los Angeles, CA, US")).toBe(false);
    expect(isInCanada(undefined)).toBe(false);
  });
});

describe("buildIcs folding", () => {
  it("folds long lines with a leading space and keeps the content", () => {
    const name = "A very long hackathon name ".repeat(6).trim();
    const ics = buildIcs([{ id: "z", name, url: "https://x.dev/z", deadlineAt: Date.UTC(2027, 0, 1) }], "T", 0);
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain(`SUMMARY:Deadline: ${name}`);
    expect(ics).toContain("TRIGGER:-PT24H");
  });
});
