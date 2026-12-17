import { describe, expect, it } from "vitest";
import {
  ANYWHERE,
  COUNTRIES,
  COUNTRY_CHOICES,
  countryChoice,
  guessCountry,
  isCountryChoice,
  notOpenToLabel,
  openToLabel,
  placeLabel,
} from "../convex/lib/countries";
import { eligibilityForVisitor } from "../convex/lib/eligibility";
import { fitSummary } from "../convex/lib/fit";
import { DEFAULT_PREFERENCES, scoreHackathon, type Scorable } from "../convex/lib/scoring";
import { cardEligibility, eligibleFor } from "../lib/cards";
import { applyFilters, NO_FILTERS } from "../lib/filters";

const NOW = Date.UTC(2026, 11, 15);
const DAY = 86_400_000;

describe("the country list", () => {
  it("offers the twelve countries and Anywhere, Anywhere last", () => {
    for (const name of [
      "Canada",
      "United States",
      "United Kingdom",
      "India",
      "Germany",
      "France",
      "Netherlands",
      "Spain",
      "Brazil",
      "Nigeria",
      "Australia",
      "Singapore",
    ]) {
      expect(COUNTRY_CHOICES).toContain(name);
    }
    expect(COUNTRY_CHOICES).toHaveLength(13);
    expect(COUNTRY_CHOICES.at(-1)).toBe(ANYWHERE);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
  });

  it("accepts only names on the list", () => {
    expect(isCountryChoice("Canada")).toBe(true);
    expect(isCountryChoice("Anywhere")).toBe(true);
    expect(isCountryChoice("canada")).toBe(false);
    expect(isCountryChoice("Atlantis")).toBe(false);
    expect(isCountryChoice("")).toBe(false);
    expect(isCountryChoice(undefined)).toBe(false);
    expect(isCountryChoice(42)).toBe(false);
    expect(isCountryChoice("toString")).toBe(false);
  });

  it("reads anything it does not know as Anywhere, and keeps saved choices", () => {
    expect(countryChoice("Canada")).toBe("Canada");
    expect(countryChoice("Nigeria")).toBe("Nigeria");
    expect(countryChoice("Atlantis")).toBe(ANYWHERE);
    expect(countryChoice(undefined)).toBe(ANYWHERE);
  });

  it("words each country the way it reads in a sentence", () => {
    expect(openToLabel("Canada")).toBe("Open to Canada");
    expect(notOpenToLabel("Canada")).toBe("Not open to Canada");
    expect(openToLabel("United States")).toBe("Open to the US");
    expect(openToLabel("United Kingdom")).toBe("Open to the UK");
    expect(notOpenToLabel("Netherlands")).toBe("Not open to the Netherlands");
    expect(openToLabel(ANYWHERE)).toBe("Open worldwide");
    expect(notOpenToLabel(ANYWHERE)).toBe("Not open worldwide");
    expect(placeLabel("Germany")).toBe("Germany");
  });
});

describe("guessCountry", () => {
  const zone = (timeZone: string, languages: string[] = ["en-US"]) =>
    guessCountry({ timeZone, languages });

  it("maps a time zone to a listed country", () => {
    expect(zone("America/Toronto")).toBe("Canada");
    expect(zone("America/Vancouver")).toBe("Canada");
    expect(zone("America/New_York")).toBe("United States");
    expect(zone("America/Indiana/Indianapolis")).toBe("United States");
    expect(zone("Pacific/Honolulu")).toBe("United States");
    expect(zone("Europe/London")).toBe("United Kingdom");
    expect(zone("Asia/Kolkata")).toBe("India");
    expect(zone("Asia/Calcutta")).toBe("India");
    expect(zone("Europe/Berlin")).toBe("Germany");
    expect(zone("Europe/Paris")).toBe("France");
    expect(zone("Europe/Amsterdam")).toBe("Netherlands");
    expect(zone("Europe/Madrid")).toBe("Spain");
    expect(zone("America/Sao_Paulo")).toBe("Brazil");
    expect(zone("Africa/Lagos")).toBe("Nigeria");
    expect(zone("Australia/Sydney")).toBe("Australia");
    expect(zone("Asia/Singapore")).toBe("Singapore");
  });

  it("says Anywhere for a real place that is not on the list, whatever the language", () => {
    expect(zone("Asia/Tokyo")).toBe(ANYWHERE);
    expect(zone("America/Mexico_City")).toBe(ANYWHERE);
    expect(zone("Europe/Rome", ["en-GB"])).toBe(ANYWHERE);
    expect(zone("Africa/Nairobi", ["en-US", "fr-FR"])).toBe(ANYWHERE);
  });

  it("falls back to the language's region only when the zone names no place", () => {
    expect(zone("UTC", ["en-GB", "en"])).toBe("United Kingdom");
    expect(zone("Etc/GMT+5", ["pt-BR"])).toBe("Brazil");
    expect(guessCountry({ languages: ["fr", "fr-FR"] })).toBe("France");
    expect(guessCountry({ timeZone: "", languages: ["zh-Hans-SG"] })).toBe("Singapore");
    expect(guessCountry({ timeZone: "UTC", languages: ["en"] })).toBe(ANYWHERE);
    expect(guessCountry({ timeZone: "UTC", languages: ["ja-JP"] })).toBe(ANYWHERE);
    expect(guessCountry({})).toBe(ANYWHERE);
  });

  it("only ever answers with a choice the server accepts", () => {
    for (const z of ["America/Toronto", "Asia/Tokyo", "UTC", "nonsense", ""]) {
      expect(isCountryChoice(zone(z, ["xx-YY"]))).toBe(true);
    }
  });
});

describe("what the page shows for the visitor's country", () => {
  const card = {
    format: "online",
    canadaEligible: "yes",
    openEnded: "unknown",
    themes: [] as string[],
  };

  it("uses the per-visitor answer when the backend sent one", () => {
    expect(eligibleFor({ canadaEligible: "yes" })).toBe("yes");
    expect(eligibleFor({ canadaEligible: "yes", eligible: "no" })).toBe("no");
    expect(eligibleFor({ canadaEligible: "no", eligible: "unknown" })).toBe("unknown");
  });

  it("names the visitor's country in the estimate and shows unknown explicitly", () => {
    const label = (eligible: string | undefined, country: string) =>
      cardEligibility({ ...card, eligible, url: "https://organizer.example" }, country).label;
    expect(label("yes", "United States")).toBe("Open to the US");
    expect(label("no", "Brazil")).toBe("Not open to Brazil");
    expect(label("unknown", "India")).toBe("Eligibility not confirmed");
    expect(label("yes", ANYWHERE)).toBe("Open worldwide");
    expect(label(undefined, "Canada")).toBe("Open to Canada");
  });

  it("filters on the visitor's eligibility, not Canada's", () => {
    const row = (name: string, canadaEligible: string, eligible?: string) => ({
      name,
      themes: [],
      format: "online",
      canadaEligible,
      eligible,
    });
    const rows = [
      row("both", "yes", "yes"),
      row("canada only", "yes", "no"),
      row("elsewhere only", "no", "yes"),
      row("not confirmed", "yes", "unknown"),
      row("older backend", "yes"),
    ];
    const names = applyFilters(rows, { ...NO_FILTERS, eligibleOnly: true }, NOW).map(
      (r) => r.name,
    );
    expect(names).toEqual(["both", "elsewhere only", "older backend"]);
    expect(applyFilters(rows, NO_FILTERS, NOW)).toHaveLength(5);
  });
});

describe("scoring for the visitor's country", () => {
  const listing = {
    format: "online" as Scorable["format"],
    openEnded: "yes" as const,
    freeStack: "yes" as const,
    prizeTotalUsd: 10_000,
    deadlineAt: NOW + 20 * DAY,
  };
  const prefs = (country: string) => ({ ...DEFAULT_PREFERENCES, country });
  const score = (h: Scorable, country: string) => scoreHackathon(h, prefs(country), NOW);
  const label = (h: Scorable, country: string) =>
    score(h, country).reasons.map((r) => r.label);

  it("names the country in the score reason", () => {
    const h = { ...listing, canadaEligible: "no" as const };
    expect(label({ ...h, eligible: "yes" }, "United States")).toContain("Open to the US");
    expect(label({ ...h, eligible: "no" }, "Germany")).toContain("Not open to Germany");
    expect(label({ ...h, eligible: "yes" }, ANYWHERE)).toContain("Open worldwide");
    expect(label({ ...h, eligible: "unknown" }, ANYWHERE)).toContain(
      "Eligibility not confirmed yet",
    );
  });

  it("scores the same listing differently per country", () => {
    const h = {
      ...listing,
      canadaEligible: "no" as const,
      regionsAllowed: ["United States"],
    };
    const us = score({ ...h, eligible: eligibilityForVisitor(h, "United States") }, "United States");
    const de = score({ ...h, eligible: eligibilityForVisitor(h, "Germany") }, "Germany");
    const any = score({ ...h, eligible: eligibilityForVisitor(h, ANYWHERE) }, ANYWHERE);
    expect(us.score - de.score).toBe(115);
    expect(us.score - any.score).toBe(20);
    // The verdict on the card follows too.
    const usFit = fitSummary(us.score, us.reasons);
    const deFit = fitSummary(de.score, de.reasons);
    expect(usFit.level).toBe("great");
    expect(usFit.pros).toContain("open to the US");
    expect(deFit.level).toBe("poor");
    expect(deFit.cons[0]).toBe("not open to Germany");
  });

  it("gives a visitor in Canada the cached score and reasons for unrelated rules", () => {
    const listings = [
      { regionsAllowed: ["Worldwide"] },
      { regionsAllowed: ["United States"] },
      { regionsAllowed: ["North America"] },
      { regionsExcluded: ["Brazil"], eligibilityNotes: "Open to all except where prohibited" },
      { eligibilityNotes: "US residents only" },
      { format: "in_person" as const, location: "Toronto, Ontario, CA", regionsAllowed: ["Canada"] },
      { format: "in_person" as const, location: "Austin, TX, US" },
      {},
    ];
    for (const extra of listings) {
      for (const canadaEligible of ["yes", "no", "unknown"] as const) {
        const h = { ...listing, ...extra, canadaEligible };
        // Before: scored straight from the stored field.
        const before = scoreHackathon({ ...h, eligible: canadaEligible }, DEFAULT_PREFERENCES, NOW);
        // Now: the ranking computes eligibility for the visitor first.
        const eligible = eligibilityForVisitor(h, "Canada");
        const after = scoreHackathon({ ...h, eligible }, prefs("Canada"), NOW);
        expect(eligible).toBe(canadaEligible);
        expect(after).toEqual(before);
      }
    }
  });

  it("does not score or display a Quebec exclusion as a Canadian disqualification or guarantee", () => {
    const h = {
      ...listing,
      name: "Province-restricted listing",
      url: "https://organizer.example/",
      themes: [],
      canadaEligible: "no" as const,
      regionsAllowed: ["Worldwide"],
      regionsExcluded: ["Quebec", "Brazil"],
    };
    const ranked = { ...h, eligible: eligibilityForVisitor(h, "Canada") };
    const card = cardEligibility(ranked, "Canada");
    expect(card.label).toBe("Province restriction: Quebec excluded");
    expect(card.tone).toBe("neutral");
    expect(card.link).toBe(h.url);
    expect(label(h, "Canada")).toContain(card.label);
    expect(score(ranked, "Canada")).toEqual(score(h, "Canada"));
    expect(score(ranked, "Canada").score).toBe(score({ ...h, eligible: "no" }, "Canada").score + 95);
    expect(applyFilters([ranked], NO_FILTERS, NOW)).toHaveLength(1);
    expect(applyFilters([ranked], { ...NO_FILTERS, eligibleOnly: true }, NOW)).toHaveLength(0);
    expect(cardEligibility({ ...h, eligible: eligibilityForVisitor(h, "Brazil") }, "Brazil").label).toBe("Not open to Brazil");
    expect(cardEligibility({ ...h, eligible: eligibilityForVisitor(h, "United States") }, "United States").label).toBe("Open to the US");
  });
});
