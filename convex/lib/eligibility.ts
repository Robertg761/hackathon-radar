// Can someone in a given country enter this hackathon? Answered from the
// allowed / excluded region lists and the free-text eligibility notes that
// the scraper stores on each listing. Pure, so it is easy to unit test.
//
// Canada retains its cached answer for older listings unless the available
// rules reveal an explicit country or Quebec restriction.

import { ANYWHERE, COUNTRIES, type CountryName } from "./countries";
import type { EligibilityEvidence } from "./eligibilityEvidence";
import type { TriState } from "./normalize";

type CanadaRuleFields = {
  regionsAllowed?: string[];
  regionsExcluded?: string[];
  rules?: string;
  notes?: string;
};

export type EligibilityInput = {
  /** Used to place in-person events; ignored for Canada. */
  format?: string;
  location?: string;
} & CanadaRuleFields;

export type StoredEligibilityFields = Pick<CanadaRuleFields, "regionsAllowed" | "regionsExcluded"> & {
  eligibilityNotes?: string;
  eligibilityEvidence?: EligibilityEvidence;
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
  /** Wider regions that include the country. */
  regions?: RegExp;
  /** Canada only: keep to the original scorer outside explicit restrictions. */
  frozen?: { elsewhereOnly: RegExp };
};

const CANADA = /\b(canada|canadian|ca residents?)\b/i;
const QUEBEC = /\bquebec\b/i;
const US_ONLY = /(us|united states|u\.s\.) (residents|citizens) only/i;
const NORTH_AMERICA_CANADA = /north america/i;
const QUEBEC_CAVEAT = "Province restriction: Quebec excluded";
const EXCEPTION = /\b(?:except(?: for)?|excluding|other than|but not|not including)\b/i;
const DENIAL = /\b(?:not open to|not available to|not eligible in|ineligible in|excluded (?:places|regions|countries|jurisdictions))\b/i;
const NEGATIVE_SCOPE = /\b(?:not open|not eligible|ineligible|prohibited|excluded)\b/i;

// When Quebec is qualified as a province of Canada, the country name is not
// a separate entry. Keep a separately listed Canada exclusion as a hard no.
function geographyText(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\bCA-QC\b/gi, "Quebec")
    .replace(/\bquebec\s*\(\s*(?:canada|ca)\s*\)/gi, "Quebec");
}

function excludedIn(text: string, place: RegExp) {
  const prose = geographyText(text)
    // Don't split e.g. a U.S. Treasury reference inside a jurisdiction list.
    .replace(/\b(?:[a-z]\.){2,}/gi, (abbreviation) => abbreviation.replace(/\./g, ""));
  return prose.split(/\n+|;|[.!?]\s+/).some((clause) => {
    const denies = DENIAL.exec(clause);
    const exception = EXCEPTION.exec(clause);
    // An exception to an exclusion is not another exclusion. Likewise,
    // "not open to residents outside Canada" doesn't exclude Canada.
    const scope = denies ?? exception;
    if (scope) {
      const before = clause.slice(0, scope.index);
      const after = clause.slice(scope.index + scope[0].length);
      const ambiguous = /\b(?:outside|non-[a-z]+)\b/i.test(after) ||
        (denies ? EXCEPTION.test(after) : NEGATIVE_SCOPE.test(before));
      if (!ambiguous && place.test(after)) return true;
    }
    if (new RegExp(`${place.source}\\s*(?:residents?\\s+)?(?:(?:is|are)\\s+)?(?:excluded|ineligible|not eligible|not permitted)\\b`, "i").test(clause)) return true;
    // Devpost's official wording often names jurisdictions inside a clause
    // about local law rather than spelling out "excluding Quebec".
    const jurisdictions = /\bwhere\b[^()]*\bprohibits?\b[^()]*\(including\b([^)]*)\)/i.exec(clause)?.[1];
    return jurisdictions !== undefined && place.test(jurisdictions);
  });
}

function canadaGeography(input: CanadaRuleFields): { eligible: "no" | "unknown"; caveat?: string } | undefined {
  const excluded = (input.regionsExcluded ?? []).map((entry) =>
    geographyText(entry)
      .replace(/^\s*(?:(?:province of|residents? of)\s+)?quebec\s*,\s*canada\s*$/i, "Quebec")
      .replace(/^\s*qc\s*$/i, "Quebec"),
  );
  const allowed = input.regionsAllowed ?? [];
  const prose = [...allowed, input.notes ?? "", input.rules ?? ""];
  if (excluded.some((entry) => CANADA.test(entry)) || prose.some((entry) => excludedIn(entry, CANADA))) {
    return { eligible: "no" };
  }
  if (!excluded.some((entry) => QUEBEC.test(entry)) && !prose.some((entry) => excludedIn(entry, QUEBEC))) {
    return undefined;
  }
  const allowedText = allowed.join(" | ");
  if (
    (allowedText && ![CANADA, WORLDWIDE, NORTH_AMERICA_CANADA].some((scope) => scope.test(allowedText))) ||
    [input.notes, input.rules].some((entry) =>
      (entry ?? "").split(/\n+|;|[!?]/).some((clause) => US_ONLY.test(clause) && !CANADA.test(clause)),
    )
  ) {
    return { eligible: "no" };
  }
  // The visitor chose a country, not a province. This neither disqualifies
  // all Canadian residents nor verifies this visitor's eligibility.
  return { eligible: "unknown", caveat: QUEBEC_CAVEAT };
}

function storedCanadaRules(h: StoredEligibilityFields): CanadaRuleFields {
  return {
    regionsAllowed: h.regionsAllowed,
    regionsExcluded: h.regionsExcluded,
    notes: h.eligibilityNotes,
    rules: h.eligibilityEvidence?.text,
  };
}

export function canadaEligibilityCaveat(h: StoredEligibilityFields): string | undefined {
  return canadaGeography(storedCanadaRules(h))?.caveat;
}

const RULES: Record<CountryName, Rules> = {
  Canada: {
    self: CANADA,
    codes: [],
    regions: NORTH_AMERICA_CANADA,
    frozen: { elsewhereOnly: US_ONLY },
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
  if (country === "Canada") {
    const geography = canadaGeography(input);
    if (geography) return geography.eligible;
  }
  const full = !rules.frozen;
  const read = full ? tidy : (text: string) => text;

  const excludedList = input.regionsExcluded ?? [];
  const excluded = read(excludedList.join(" | "));
  if (full && names(rules, excluded)) return "no";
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
 * Recheck explicit Canada and Quebec rules to correct stale cached answers
 * without having to re-scrape those listings first.
 */
export function eligibilityForVisitor(
  h: StoredEligibilityFields & {
    canadaEligible: TriState;
    format?: string;
    location?: string;
  },
  country: string,
): TriState {
  if (country === "Canada") return canadaGeography(storedCanadaRules(h))?.eligible ?? h.canadaEligible;
  return eligibilityFor(country, {
    regionsAllowed: h.regionsAllowed,
    regionsExcluded: h.regionsExcluded,
    notes: h.eligibilityNotes,
    format: h.format,
    location: h.location,
  });
}
