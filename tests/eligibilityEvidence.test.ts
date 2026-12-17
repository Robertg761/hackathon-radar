import { describe, expect, it } from "vitest";
import { verifyEligibilityExcerpt } from "../convex/lib/eligibilityEvidence";
import { parseDetail } from "../convex/sources/detail";
import { cardEligibility } from "../lib/cards";

const event = "https://organizer.example/rules";
const lineOne = "All participants must be at least 18 years old.";
const lineTwo = "Students enrolled in Canadian colleges may enter.";
const markdown = "## Who can enter\n\n- " + lineOne + "\n\n- " + lineTwo;

describe("organizer eligibility evidence", () => {
  it("stores source wording and the source citation from the same page capture", () => {
    const fields = parseDetail({
      eligibilityNotes: "Canadian college students 18+",
      eligibilityExcerpt: lineOne + "   " + lineTwo,
      regionsAllowed: ["Canada"],
    }, markdown, event);
    expect(fields.eligibilityNotes).toBe("Canadian college students 18+");
    expect(fields.regionsAllowed).toEqual(["Canada"]);
    expect(fields.eligibilityEvidence).toEqual({ text: lineOne + "\n" + lineTwo, url: event });
  });

  it("does not accept paraphrases, partial sentences or stitched passages", () => {
    const paraphrase = "Students older than 17 can join.";
    expect(parseDetail({ eligibilityNotes: paraphrase, eligibilityExcerpt: paraphrase }, markdown, event))
      .not.toHaveProperty("eligibilityEvidence");
    expect(verifyEligibilityExcerpt("Canadian colleges may enter.", markdown, event)).toBeUndefined();
    expect(verifyEligibilityExcerpt(lineOne + " " + lineTwo,
      markdown.replace(lineTwo, "An intermediate line.\n\n" + lineTwo), event)).toBeUndefined();
  });

  it("rejects missing, malformed, and unsafe evidence", () => {
    expect(verifyEligibilityExcerpt(lineOne, "", event)).toBeUndefined();
    expect(verifyEligibilityExcerpt(lineOne, markdown)).toBeUndefined();
    expect(verifyEligibilityExcerpt({ text: lineOne }, markdown, event)).toBeUndefined();
    expect(verifyEligibilityExcerpt(lineOne, markdown, "javascript:void(0)")).toBeUndefined();
    expect(verifyEligibilityExcerpt("a".repeat(401), "a".repeat(401), event)).toBeUndefined();
  });
});

describe("card eligibility", () => {
  const base = { canadaEligible: "yes", url: "https://organizer.example/" };

  it("shows an organizer excerpt without claiming it proves the country verdict", () => {
    expect(cardEligibility({
      ...base,
      eligible: "unknown",
      eligibilityEvidence: { text: lineOne, url: event },
    }, "Canada")).toEqual({
      label: "Eligibility not confirmed",
      tone: "neutral",
      excerpt: lineOne,
      link: event,
    });
  });

  it("only links to the event and never displays generated notes as a quote", () => {
    const oldRow = { ...base, eligibilityNotes: "Canadian college students 18+" };
    expect(cardEligibility(oldRow, "Canada")).toEqual({
      label: "Open to Canada",
      tone: "good",
      excerpt: undefined,
      link: base.url,
    });
  });
});
