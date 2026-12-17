// The countries a visitor can pick for eligibility, how they read in a
// sentence, and a first guess for a new visitor from their browser. Pure and
// shared by the backend (validation, scoring) and the page (picker, labels).

/** The choice for visitors who'd rather not say, or whose country isn't listed. */
export const ANYWHERE = "Anywhere";

/**
 * `name` is what is stored in preferences.country. `label` is how the country
 * reads after "Open to". `code` is its ISO 3166-1 alpha-2 code.
 */
export const COUNTRIES = [
  { name: "Australia", code: "AU", label: "Australia" },
  { name: "Brazil", code: "BR", label: "Brazil" },
  { name: "Canada", code: "CA", label: "Canada" },
  { name: "France", code: "FR", label: "France" },
  { name: "Germany", code: "DE", label: "Germany" },
  { name: "India", code: "IN", label: "India" },
  { name: "Netherlands", code: "NL", label: "the Netherlands" },
  { name: "Nigeria", code: "NG", label: "Nigeria" },
  { name: "Singapore", code: "SG", label: "Singapore" },
  { name: "Spain", code: "ES", label: "Spain" },
  { name: "United Kingdom", code: "GB", label: "the UK" },
  { name: "United States", code: "US", label: "the US" },
] as const;

export type CountryName = (typeof COUNTRIES)[number]["name"];
export type CountryChoice = CountryName | typeof ANYWHERE;

/** Everything the picker offers, "Anywhere" last. */
export const COUNTRY_CHOICES: CountryChoice[] = [...COUNTRIES.map((c) => c.name), ANYWHERE];

export function isCountryChoice(value: unknown): value is CountryChoice {
  return typeof value === "string" && (COUNTRY_CHOICES as string[]).includes(value);
}

/** A stored country, or "Anywhere" for anything this version does not know. */
export function countryChoice(value: unknown): CountryChoice {
  return isCountryChoice(value) ? value : ANYWHERE;
}

/** How a country reads in a sentence: "Canada", "the US", "the Netherlands". */
export function placeLabel(country: string) {
  return COUNTRIES.find((c) => c.name === country)?.label ?? country;
}

/** "Open to Canada", "Open to the US", or "Open worldwide" for Anywhere. */
export function openToLabel(country: string) {
  return country === ANYWHERE ? "Open worldwide" : `Open to ${placeLabel(country)}`;
}

/** "Not open to Canada", "Not open to the US". */
export function notOpenToLabel(country: string) {
  return country === ANYWHERE ? "Not open worldwide" : `Not open to ${placeLabel(country)}`;
}

// ----------------------------------------------------------- first guess

// IANA time zones by country. A zone is a much better hint of where someone
// is than their browser language (en-US is the default almost everywhere).
const ZONES: Record<CountryName, RegExp> = {
  Australia: /^Australia\//,
  Brazil:
    /^(Brazil\/|America\/(Sao_Paulo|Rio_Branco|Manaus|Belem|Fortaleza|Recife|Bahia|Cuiaba|Campo_Grande|Porto_Velho|Boa_Vista|Maceio|Araguaina|Noronha|Santarem|Eirunepe)$)/,
  Canada:
    /^(Canada\/|America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns|Regina|Montreal|Moncton|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Thunder_Bay|Nipigon|Rainy_River|Atikokan|Swift_Current|Cambridge_Bay|Inuvik|Dawson|Dawson_Creek|Fort_Nelson|Creston|Rankin_Inlet|Resolute|Pangnirtung|Blanc-Sablon)$)/,
  France: /^Europe\/Paris$/,
  Germany: /^Europe\/(Berlin|Busingen)$/,
  India: /^Asia\/(Kolkata|Calcutta)$/,
  Netherlands: /^Europe\/Amsterdam$/,
  Nigeria: /^Africa\/Lagos$/,
  Singapore: /^(Asia\/)?Singapore$/,
  Spain: /^(Europe\/Madrid|Africa\/Ceuta|Atlantic\/Canary)$/,
  "United Kingdom": /^(Europe\/(London|Belfast)|GB)$/,
  "United States":
    /^(US\/|America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Sitka|Nome|Adak|Metlakatla|Yakutat|Menominee|Indiana\/|Kentucky\/|North_Dakota\/|Indianapolis$|Louisville$)|Pacific\/Honolulu$)/,
};

/** Zones that say nothing about where the visitor is. */
const NO_PLACE = /^(UTC|GMT|Etc\/|Universal$|Zulu$)/i;

/**
 * A starting country for a first-time visitor. The time zone decides when it
 * names a real place: a listed country, or "Anywhere" when the place is not
 * on the list. Only when there is no usable zone does the browser language's
 * region ("en-GB", "pt-BR") get a say. Never used once a choice is saved.
 */
export function guessCountry(hint: {
  timeZone?: string;
  languages?: readonly string[];
}): CountryChoice {
  const zone = hint.timeZone?.trim();
  if (zone && !NO_PLACE.test(zone)) {
    const match = COUNTRIES.find((c) => ZONES[c.name].test(zone));
    return match?.name ?? ANYWHERE;
  }
  for (const language of hint.languages ?? []) {
    const region = /^[a-z]{2,3}(?:-[A-Za-z]{4})?-([A-Za-z]{2})\b/.exec(language)?.[1].toUpperCase();
    const match = region && COUNTRIES.find((c) => c.code === region);
    if (match) return match.name;
  }
  return ANYWHERE;
}
