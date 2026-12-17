// Can someone in a given country enter this hackathon? Answered from the
// allowed / excluded region lists and the free-text eligibility notes that
// the scraper stores on each listing. Pure, so it is easy to unit test.
//
// Canada was the app's only country at first, and its answer is still stored
// on every listing (`canadaEligible`). Canada's rules below are frozen to
// exactly what that field has always meant, so nothing changes for a visitor
// in Canada. Every other country uses the fuller rule set.

import { ANYWHERE, COUNTRIES, type CountryName } from "./countries";
import type { TriState } from "./normalize";

export type EligibilityInput = {
  regionsAllowed?: string[];
  regionsExcluded?: string[];
  notes?: string;
  /** Used to place in-person events; ignored for Canada. */
  format?: string;
  location?: string;
};

const WORLDWIDE =
  /\b(worldwide|global(ly)?|all countries|anywhere|international|open to (all|everyone))\b/i;
const NEGATION = /(not|except|exclud|ineligible)/i;

// A mention of a place, as a whole word. Written without lookbehind so the
// same code runs in every browser the page supports.
const word = (alternatives: string) =>
  new RegExp(`(?:^|[^a-z0-9])(?:${alternatives})(?![a-z0-9])`, "i");

// "US" and "UK" are also written as bare codes in running text. They only
// count in capitals, so "join us and build" is never read as a country.
const capitals = (codes: string) => new RegExp(`(?:^|[^A-Za-z0-9])(?:${codes})(?![A-Za-z0-9])`);
const people = "(?:residents?|citizens?|nationals?|students?)";

// Wider regions a country belongs to.
const NORTH_AMERICA = "north america";
const AMERICAS = "(?:the )?americas";
const LATAM = "latin america|latam|south america";
const EU = "european union|e\\.u\\.|eu|eea|european economic area|eurozone|schengen";
const EUROPE = "europe(?:an)?(?! union| economic)";
const EMEA = "emea";
const ASIA = "asia(?:n)?";
const APAC = "apac|asia[- ]pacific";
const SOUTH_EAST_ASIA = "south[- ]?east asia|asean";
const AFRICA = "africa(?:n)?";
const OCEANIA = "oceania|australasia|anz|australia and new zealand";

type Rules = {
  /** Names the country or the people who live there. */
  self: RegExp;
  /** The country's code where it is unambiguous in running text ("US", "UK"). */
  selfCode?: RegExp;
  /** Codes accepted as a whole list entry, e.g. ["US"] or ["UK", "GB"]. */
  codes: string[];
  /** Parts of the country: excluding one excludes people who live there. */
  parts?: RegExp;
  /** Wider regions that include the country. */
  regions?: RegExp;
  /** Canada only: keep to the original rules (see the top of this file). */
  frozen?: { elsewhereOnly: RegExp };
};

const CANADA = /\b(canada|canadian|ca residents?)\b/i;

const RULES: Record<CountryName, Rules> = {
  Canada: {
    self: CANADA,
    codes: [],
    parts: /quebec/i,
    regions: /north america/i,
    frozen: { elsewhereOnly: /(us|united states|u\.s\.) (residents|citizens) only/i },
  },
  "United States": {
    self: word(`united states(?: of america)?|u\\.s\\.a?\\.?|usa|american ${people}`),
    selfCode: capitals("US|USA"),
    codes: ["US", "USA"],
    regions: word(`${NORTH_AMERICA}|${AMERICAS}`),
  },
  "United Kingdom": {
    self: word(
      "united kingdom|great britain|britain|british|england|scotland|wales|northern ireland|u\\.k\\.",
    ),
    selfCode: capitals("UK"),
    codes: ["UK", "GB"],
    regions: word(`${EUROPE}|${EMEA}`),
  },
  India: {
    self: word("india|indian"),
    codes: ["IN"],
    regions: word(`${ASIA}|${APAC}`),
  },
  Germany: {
    self: word(`germany|deutschland|german ${people}`),
    codes: ["DE"],
    regions: word(`${EU}|${EUROPE}|${EMEA}|dach`),
  },
  France: {
    self: word(`france|french ${people}`),
    codes: ["FR"],
    regions: word(`${EU}|${EUROPE}|${EMEA}`),
  },
  Netherlands: {
    self: word(`netherlands|holland|dutch ${people}`),
    codes: ["NL"],
    regions: word(`${EU}|${EUROPE}|${EMEA}|benelux`),
  },
  Spain: {
    self: word(`spain|españa|spanish ${people}`),
    codes: ["ES"],
    regions: word(`${EU}|${EUROPE}|${EMEA}`),
  },
  Brazil: {
    self: word("bra[sz]il(?:ians?)?"),
    codes: ["BR"],
    regions: word(`${LATAM}|${AMERICAS}`),
  },
  Nigeria: {
    self: word("nigeria(?:ns?)?"),
    codes: ["NG"],
    regions: word(`${AFRICA}|${EMEA}`),
  },
  Australia: {
    self: word("australia(?:ns?)?"),
    codes: ["AU"],
    regions: word(`${OCEANIA}|${APAC}`),
  },
  Singapore: {
    self: word("singapore(?:ans?)?"),
    codes: ["SG"],
    regions: word(`${ASIA}|${APAC}|${SOUTH_EAST_ASIA}`),
  },
};

/** Whether `text` names the country. */
const names = (rules: Rules, text: string) =>
  rules.self.test(text) || Boolean(rules.selfCode?.test(text));

const rulesFor = (country: string): Rules | undefined =>
  Object.hasOwn(RULES, country) ? RULES[country as CountryName] : undefined;

/** Every place the rules know, for spotting "<somewhere else> only". */
const PLACES = [
  ...Object.values(RULES).flatMap((r) => (r.selfCode ? [r.self, r.selfCode] : [r.self])),
  ...[
    NORTH_AMERICA,
    AMERICAS,
    LATAM,
    EU,
    EUROPE,
    EMEA,
    ASIA,
    APAC,
    SOUTH_EAST_ASIA,
    AFRICA,
    OCEANIA,
  ].map(word),
];

// "South Africa" is a country, not the region Nigeria is in.
const tidy = (text: string) => text.replace(/south africa/gi, "ZA");

/** A list entry that is, or contains, one of the country's codes ("US", "US/CA"). */
function hasCode(rules: Rules, entries: string[]) {
  return entries.some((entry) =>
    entry
      .split(/[,/&|]|\band\b|\bor\b/i)
      .some((part) => rules.codes.includes(part.trim().toUpperCase())),
  );
}

/** An allowed entry that names the country only to leave it out ("Worldwide except Brazil"). */
function leftOut(rules: Rules, entries: string[]) {
  return entries.some((entry) => {
    const tail = /\b(?:except|excluding|other than|but not|not including)\b(.*)$/i.exec(entry)?.[1];
    return tail !== undefined && names(rules, tail);
  });
}

/** Notes that limit entry to one place: "US residents only", "only open to residents of India". */
function limitedTo(place: RegExp, notes: string) {
  const p = place.source;
  const only = "(?:only|Only|ONLY)";
  return (
    new RegExp(`${p}[^.;,]{0,30}\\b${only}\\b`, place.flags).test(notes) ||
    new RegExp(
      `\\b${only}\\s+(?:open|available|eligible|for|to|residents|citizens|nationals|participants|students|teams|applicants|developers)\\b[^.;]{0,40}${p}`,
      place.flags,
    ).test(notes)
  );
}

/**
 * The country an in-person event is in. Reads a trailing country code in the
 * three-part form MLH uses ("Toronto, Ontario, CA", "Isla Vista, CA, US"), so
 * a two-part "Newark, DE" is not taken for Germany, or else a country name.
 */
export function countryOfLocation(location: string | undefined): CountryName | undefined {
  if (!location) return undefined;
  const parts = location.split(",").map((p) => p.trim());
  const last = parts[parts.length - 1].toUpperCase();
  if (parts.length >= 3 || last === "UK" || last === "USA") {
    const byCode = COUNTRIES.find(
      (c) => c.code === last || RULES[c.name].codes.includes(last),
    );
    if (byCode) return byCode.name;
  }
  return COUNTRIES.find((c) => names(RULES[c.name], location))?.name;
}

/**
 * An in-person event whose only "allowed region" is the country it takes
 * place in. That entry comes from the venue, not from the rules (see
 * sources/mlh.ts), so for visitors elsewhere it is no proof they are barred.
 */
function allowedByVenueOnly(input: EligibilityInput) {
  const allowed = input.regionsAllowed ?? [];
  if (input.format !== "in_person" || allowed.length !== 1) return false;
  const venue = countryOfLocation(input.location);
  return venue !== undefined && names(RULES[venue], allowed[0]);
}

/** "Anywhere": only an event that says it is open worldwide counts as confirmed. */
function worldwideOnly(input: EligibilityInput): TriState {
  const allowed = (input.regionsAllowed ?? []).join(" | ");
  if (allowed) return WORLDWIDE.test(allowed) ? "yes" : "unknown";
  return WORLDWIDE.test(input.notes ?? "") ? "yes" : "unknown";
}

/**
 * Decide whether someone in `country` can enter: "yes", "no", or "unknown"
 * when the listing does not say. `country` is a name from lib/countries.ts;
 * "Anywhere" (or a name this version does not know) only confirms events
 * that are open worldwide.
 */
export function eligibilityFor(country: string, input: EligibilityInput): TriState {
  const rules = rulesFor(country);
  if (country === ANYWHERE || !rules) return worldwideOnly(input);
  const full = !rules.frozen;
  const read = full ? tidy : (text: string) => text;

  const excludedList = input.regionsExcluded ?? [];
  const excluded = read(excludedList.join(" | "));
  if (names(rules, excluded) || rules.parts?.test(excluded)) return "no";
  if (full && (hasCode(rules, excludedList) || rules.regions?.test(excluded))) return "no";

  const allowedList = full && allowedByVenueOnly(input) ? [] : (input.regionsAllowed ?? []);
  const allowed = read(allowedList.join(" | "));
  if (allowed) {
    if (full && leftOut(rules, allowedList)) return "no";
    if (names(rules, allowed) || WORLDWIDE.test(allowed) || rules.regions?.test(allowed)) {
      return "yes";
    }
    return full && hasCode(rules, allowedList) ? "yes" : "no";
  }

  const notes = read(input.notes ?? "");
  if (rules.frozen) {
    if (rules.frozen.elsewhereOnly.test(notes)) return "no";
  } else if (
    !names(rules, notes) &&
    !rules.regions?.test(notes) &&
    !WORLDWIDE.test(notes) &&
    PLACES.some((place) => limitedTo(place, notes))
  ) {
    return "no";
  }
  if (names(rules, notes) && NEGATION.test(notes)) return "unknown";
  if (names(rules, notes) || WORLDWIDE.test(notes)) return "yes";
  if (full && rules.regions?.test(notes)) return NEGATION.test(notes) ? "unknown" : "yes";
  // An in-person event is open to people in the country it is held in.
  if (full && input.format === "in_person" && countryOfLocation(input.location) === country) {
    return "yes";
  }
  return "unknown";
}

/**
 * Eligibility of a stored listing for one visitor's country, at read time.
 * Canada's answer is the one stored when the listing was scraped (the same
 * function, cached), so a visitor in Canada ranks exactly as before.
 */
export function eligibilityForVisitor(
  h: {
    canadaEligible: TriState;
    regionsAllowed?: string[];
    regionsExcluded?: string[];
    eligibilityNotes?: string;
    format?: string;
    location?: string;
  },
  country: string,
): TriState {
  if (country === "Canada") return h.canadaEligible;
  return eligibilityFor(country, {
    regionsAllowed: h.regionsAllowed,
    regionsExcluded: h.regionsExcluded,
    notes: h.eligibilityNotes,
    format: h.format,
    location: h.location,
  });
}
