import { describe, expect, it } from "vitest";
import { COUNTRIES } from "../convex/lib/countries";
import {
  canadaEligibilityCaveat,
  countryOfLocation,
  eligibilityFor,
  eligibilityForVisitor,
  type EligibilityInput,
} from "../convex/lib/eligibility";
import { canadaEligibility, type TriState } from "../convex/lib/normalize";

// The original Canada-only function. Keep unrelated outcomes unchanged.
const CANADA = /\b(canada|canadian|ca residents?)\b/i;
const WORLDWIDE =
  /\b(worldwide|global(ly)?|all countries|anywhere|international|open to (all|everyone))\b/i;
function legacyCanadaEligibility(input: {
  regionsAllowed?: string[];
  regionsExcluded?: string[];
  notes?: string;
}): TriState {
  const excluded = (input.regionsExcluded ?? []).join(" | ");
  if (CANADA.test(excluded) || /quebec/i.test(excluded)) return "no";
  const allowed = (input.regionsAllowed ?? []).join(" | ");
  if (allowed) {
    if (CANADA.test(allowed) || WORLDWIDE.test(allowed)) return "yes";
    if (/north america/i.test(allowed)) return "yes";
    return "no";
  }
  const notes = input.notes ?? "";
  if (/(us|united states|u\.s\.) (residents|citizens) only/i.test(notes)) return "no";
  if (CANADA.test(notes) && /(not|except|exclud|ineligible)/i.test(notes)) {
    return "unknown";
  }
  if (CANADA.test(notes) || WORLDWIDE.test(notes)) return "yes";
  return "unknown";
}

const LISTS: (string[] | undefined)[] = [
  undefined,
  [],
  ["Worldwide"],
  ["Global"],
  ["Canada"],
  ["CA"],
  ["United States"],
  ["US", "Canada"],
  ["USA and Canada"],
  ["North America"],
  ["North America", "Europe"],
  ["EU"],
  ["European Union", "UK"],
  ["Brazil", "Italy"],
  ["India"],
  ["South Africa"],
  ["Canadian residents"],
  ["Asia", "Africa"],
  ["International"],
];
const NOTES: (string | undefined)[] = [
  undefined,
  "",
  "Open to US residents only",
  "U.S. citizens only",
  "United States residents only",
  "Campus residents only",
  "Open worldwide",
  "Open to everyone, anywhere",
  "Open to residents of Canada and the United States",
  "EU residents only",
  "Only open to residents of India",
  "North America only",
  "Open to students in North America",
  "Must be 18 or older",
  "Open globally, void where prohibited",
  "South Africa residents only",
  "CA residents welcome",
];

const CASES: EligibilityInput[] = [];
for (const regionsAllowed of LISTS)
  for (const regionsExcluded of LISTS)
    for (const notes of NOTES) CASES.push({ regionsAllowed, regionsExcluded, notes });

describe("Canada eligibility outside explicit geographic exceptions", () => {
  it(`agrees with the original Canada-only function on ${CASES.length} inputs`, () => {
    const seen = new Set<TriState>();
    for (const input of CASES) {
      const want = legacyCanadaEligibility(input);
      seen.add(want);
      expect(canadaEligibility(input), JSON.stringify(input)).toBe(want);
      expect(eligibilityFor("Canada", input), JSON.stringify(input)).toBe(want);
    }
    // The inputs exercise every answer, not just one branch.
    expect([...seen].sort()).toEqual(["no", "unknown", "yes"]);
  });

  it("ignores venue details for Canada, as before", () => {
    const venue = { format: "in_person", location: "Toronto, Ontario, CA" };
    for (const input of CASES.slice(0, 400)) {
      expect(eligibilityFor("Canada", { ...input, ...venue })).toBe(legacyCanadaEligibility(input));
    }
  });

  it("preserves the cached Canada answer when there is no recognized explicit exception", () => {
    const h = { canadaEligible: "yes" as const, regionsAllowed: ["United States"] };
    expect(eligibilityForVisitor(h, "Canada")).toBe("yes");
    expect(eligibilityForVisitor(h, "United States")).toBe("yes");
    expect(eligibilityForVisitor(h, "India")).toBe("no");
  });
});

describe("Canada and Quebec exclusions", () => {
  it.each([
    { regionsExcluded: ["Quebec", "Cuba"], regionsAllowed: ["Worldwide"] },
    { regionsExcluded: ["Province of Québec (Canada)"] },
    { regionsExcluded: ["Québec, Canada"] },
    { regionsExcluded: ["CA-QC"] },
    { regionsAllowed: ["All countries except Brazil and Quebec"] },
    { notes: "Canadian residents (excluding Quebec) may enter" },
    { notes: "Open to all except residents of Québec (Canada)" },
    { notes: "Open worldwide. Quebec residents are ineligible." },
    { rules: "Residents of a territory where local law prohibits entry (including, but not limited to, Brazil, Quebec, and jurisdictions sanctioned by the U.S. Treasury) may not participate." },
  ])("uses an unknown country verdict plus a caveat for %j", (input: EligibilityInput) => {
    expect(canadaEligibility(input)).toBe("unknown");
    for (const canadaEligible of ["yes", "no", "unknown"] as const) {
      const h = {
        regionsAllowed: input.regionsAllowed,
        regionsExcluded: input.regionsExcluded,
        eligibilityNotes: input.notes,
        eligibilityEvidence: input.rules ? { text: input.rules, url: "https://example.org/rules" } : undefined,
        canadaEligible,
      };
      expect(eligibilityForVisitor(h, "Canada")).toBe("unknown");
      expect(canadaEligibilityCaveat(h)).toBe("Province restriction: Quebec excluded");
    }
  });

  it.each([
    { regionsExcluded: ["Canada", "Quebec"], regionsAllowed: ["Worldwide"] },
    { regionsExcluded: ["Quebec"], regionsAllowed: ["United States"] },
    { regionsExcluded: ["Quebec"], notes: "US residents only" },
    { regionsAllowed: ["Worldwide"], regionsExcluded: ["Quebec"], notes: "US residents only" },
    { regionsAllowed: ["Worldwide except Canada"] },
    { notes: "Not open to residents of Canada." },
  ])("keeps genuine Canadian disqualification ahead of a Quebec caveat for %j", (input: EligibilityInput) => {
    const h = { regionsAllowed: input.regionsAllowed, regionsExcluded: input.regionsExcluded, eligibilityNotes: input.notes, canadaEligible: "yes" as const };
    expect(canadaEligibility(input)).toBe("no");
    expect(eligibilityForVisitor(h, "Canada")).toBe("no");
    expect(canadaEligibilityCaveat(h)).toBeUndefined();
  });

  it("does not infer a restriction from a location mention", () => {
    const h = { canadaEligible: "yes" as const, regionsAllowed: ["Worldwide"], eligibilityNotes: "Organized in Québec, Canada." };
    expect(eligibilityForVisitor(h, "Canada")).toBe("yes");
    expect(canadaEligibilityCaveat(h)).toBeUndefined();
  });

  it.each([
    "Not open to residents outside Canada.",
    "The following countries are excluded, except Canada.",
    "Not open to residents of those areas except Canada.",
  ])("does not infer a country exclusion from %s", (eligibilityNotes) => {
    const h = { canadaEligible: "yes" as const, eligibilityNotes };
    expect(eligibilityForVisitor(h, "Canada")).toBe("yes");
    expect(canadaEligibilityCaveat(h)).toBeUndefined();
  });
});

describe("eligibilityFor other countries", () => {
  const allowed = (...regionsAllowed: string[]) => ({ regionsAllowed });
  const excluded = (...regionsExcluded: string[]) => ({ regionsExcluded });
  const notes = (text: string) => ({ notes: text });

  it("says yes to every listed country when an event is open worldwide", () => {
    for (const c of COUNTRIES) {
      expect(eligibilityFor(c.name, allowed("Worldwide")), c.name).toBe("yes");
      expect(eligibilityFor(c.name, notes("Open to everyone")), c.name).toBe("yes");
      expect(eligibilityFor(c.name, {}), c.name).toBe("unknown");
    }
  });

  it("reads 'US only' in its common spellings", () => {
    for (const input of [
      allowed("US only"),
      allowed("United States"),
      allowed("USA"),
      allowed("US"),
      allowed("U.S. residents"),
      notes("Open to US residents only"),
      notes("U.S. citizens only"),
    ]) {
      expect(eligibilityFor("United States", input), JSON.stringify(input)).toBe("yes");
      expect(eligibilityFor("India", input), JSON.stringify(input)).toBe("no");
      expect(eligibilityFor("Germany", input), JSON.stringify(input)).toBe("no");
    }
  });

  it("does not mistake the word 'us' for the United States", () => {
    expect(eligibilityFor("United States", notes("Join us and build something"))).toBe("unknown");
    expect(eligibilityFor("India", notes("Join us and build something"))).toBe("unknown");
    expect(eligibilityFor("United Kingdom", notes("Tell us only what you built"))).toBe("unknown");
  });

  it("knows which countries 'EU residents' covers", () => {
    for (const input of [allowed("EU residents"), allowed("European Union"), notes("EU residents only")]) {
      for (const c of ["Germany", "France", "Netherlands", "Spain"]) {
        expect(eligibilityFor(c, input), `${c} ${JSON.stringify(input)}`).toBe("yes");
      }
      // Not in the EU.
      expect(eligibilityFor("United Kingdom", input)).toBe("no");
      expect(eligibilityFor("United States", input)).toBe("no");
    }
    expect(eligibilityFor("United Kingdom", allowed("Europe"))).toBe("yes");
    expect(eligibilityFor("Germany", allowed("UK", "US"))).toBe("no");
  });

  it("places countries in their wider regions", () => {
    expect(eligibilityFor("United States", allowed("North America"))).toBe("yes");
    expect(eligibilityFor("Brazil", allowed("North America"))).toBe("no");
    expect(eligibilityFor("Brazil", allowed("Latin America"))).toBe("yes");
    expect(eligibilityFor("India", allowed("APAC"))).toBe("yes");
    expect(eligibilityFor("Singapore", allowed("Southeast Asia"))).toBe("yes");
    expect(eligibilityFor("Australia", allowed("Asia-Pacific"))).toBe("yes");
    expect(eligibilityFor("Nigeria", allowed("Africa"))).toBe("yes");
    // South Africa is a country, not Nigeria's region.
    expect(eligibilityFor("Nigeria", allowed("South Africa"))).toBe("no");
    expect(eligibilityFor("Nigeria", notes("Open to students in North America"))).toBe("unknown");
    expect(eligibilityFor("United States", notes("Open to students in North America"))).toBe("yes");
  });

  it("honours excluded lists, including a region and 'worldwide except'", () => {
    expect(eligibilityFor("Brazil", excluded("Brazil", "Italy", "Quebec"))).toBe("no");
    expect(eligibilityFor("France", excluded("Brazil", "Italy", "Quebec"))).toBe("unknown");
    expect(eligibilityFor("Germany", excluded("EU"))).toBe("no");
    expect(eligibilityFor("India", { ...allowed("Worldwide"), ...excluded("IN", "CN") })).toBe("no");
    expect(eligibilityFor("Brazil", allowed("Worldwide except Brazil"))).toBe("no");
    expect(eligibilityFor("Spain", allowed("Worldwide except Brazil"))).toBe("yes");
    expect(eligibilityFor("Spain", { ...allowed("Worldwide"), ...excluded("Cuba", "Iran") })).toBe("yes");
  });

  it("accepts country codes as list entries only for other countries", () => {
    expect(eligibilityFor("United States", allowed("US", "CA", "UK"))).toBe("yes");
    expect(eligibilityFor("United Kingdom", allowed("US/UK"))).toBe("yes");
    expect(eligibilityFor("India", allowed("IN"))).toBe("yes");
    expect(eligibilityFor("France", allowed("US", "CA", "UK"))).toBe("no");
  });

  it("is cautious with notes it cannot read", () => {
    expect(eligibilityFor("India", notes("Not open to residents of India"))).toBe("unknown");
    expect(eligibilityFor("France", notes("Japan residents only"))).toBe("unknown");
    expect(eligibilityFor("United States", notes("Teams of up to 4 only"))).toBe("unknown");
    expect(eligibilityFor("United States", notes("Online only. Hosted in Berlin, Germany"))).toBe("unknown");
    expect(eligibilityFor("Nigeria", notes("Only open to residents of India"))).toBe("no");
  });

  it("treats an in-person event as open to the country it is held in", () => {
    const at = (location: string, extra: EligibilityInput = {}) => ({
      format: "in_person",
      location,
      ...extra,
    });
    expect(eligibilityFor("United States", at("Isla Vista, CA, US"))).toBe("yes");
    expect(eligibilityFor("India", at("Rajpura, Punjab, IN"))).toBe("yes");
    expect(eligibilityFor("Germany", at("Berlin, Germany"))).toBe("yes");
    expect(eligibilityFor("United Kingdom", at("London, UK"))).toBe("yes");
    expect(eligibilityFor("India", at("Isla Vista, CA, US"))).toBe("unknown");
    // Online events say nothing about where entrants must live.
    expect(eligibilityFor("Germany", { format: "online", location: "Berlin, Germany" })).toBe("unknown");
    // MLH marks a Canadian venue as "allowed: Canada"; that is the venue,
    // not a rule, so nobody elsewhere is told they are barred.
    const canadian = at("Toronto, Ontario, CA", allowed("Canada"));
    expect(eligibilityFor("United States", canadian)).toBe("unknown");
    expect(eligibilityFor("Canada", canadian)).toBe("yes");
    // A real allow-list on an in-person event still counts.
    expect(eligibilityFor("United States", at("Toronto, Ontario, CA", allowed("Canada", "Mexico")))).toBe("no");
  });
});

describe("countryOfLocation", () => {
  it("reads MLH's trailing country code but not a state code", () => {
    expect(countryOfLocation("Toronto, Ontario, CA")).toBe("Canada");
    expect(countryOfLocation("Isla Vista, CA, US")).toBe("United States");
    expect(countryOfLocation("Newark, DE")).toBeUndefined();
    expect(countryOfLocation("Indianapolis, IN")).toBeUndefined();
    expect(countryOfLocation("Patiala, India")).toBe("India");
    expect(countryOfLocation("Online")).toBeUndefined();
    expect(countryOfLocation(undefined)).toBeUndefined();
  });
});

describe("Anywhere", () => {
  it("only confirms events that are open worldwide", () => {
    expect(eligibilityFor("Anywhere", { regionsAllowed: ["Worldwide"] })).toBe("yes");
    expect(eligibilityFor("Anywhere", { notes: "Open to everyone" })).toBe("yes");
    expect(eligibilityFor("Anywhere", { regionsAllowed: ["United States"] })).toBe("unknown");
    expect(eligibilityFor("Anywhere", { regionsAllowed: ["Canada", "EU"] })).toBe("unknown");
    expect(eligibilityFor("Anywhere", { notes: "US residents only" })).toBe("unknown");
    expect(eligibilityFor("Anywhere", {})).toBe("unknown");
    // A stored "yes for Canada" is not a yes for everyone.
    expect(eligibilityForVisitor({ canadaEligible: "yes", regionsAllowed: ["Canada"] }, "Anywhere")).toBe("unknown");
  });

  it("treats a country this version does not know like Anywhere", () => {
    expect(eligibilityFor("Atlantis", { regionsAllowed: ["Worldwide"] })).toBe("yes");
    expect(eligibilityFor("Atlantis", { regionsAllowed: ["Canada"] })).toBe("unknown");
    expect(eligibilityFor("constructor", { regionsAllowed: ["Canada"] })).toBe("unknown");
  });
});
