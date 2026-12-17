// Pure helpers for the card grid: which tags a card shows, and how the list
// can be sorted. Kept free of React so they are easy to test.

import { notOpenToLabel, openToLabel } from "../convex/lib/countries";
import { canadaEligibilityCaveat, type StoredEligibilityFields } from "../convex/lib/eligibility";
import { eligibilitySourceUrl } from "../convex/lib/eligibilityEvidence";

export type TagTone = "good" | "bad" | "neutral" | "theme";
export type Tag = { label: string; tone: TagTone };

type Taggable = {
  format: string;
  location?: string;
  requiredPlatform?: string;
  openEnded: string;
  teamRules?: string;
  themes: string[];
};

/**
 * Whether the visitor can enter from their country: the per-visitor answer
 * when the backend sent one, else the stored answer for Canada (a backend
 * from before countries could be chosen).
 */
export function eligibleFor(h: { eligible?: string; canadaEligible: string }) {
  return h.eligible ?? h.canadaEligible;
}

/** Keep the ranking estimate separate from any verified organizer wording. */
export function cardEligibility(
  h: StoredEligibilityFields & { eligible?: string; canadaEligible: string; url: string },
  country: string,
) {
  const eligible = eligibleFor(h);
  const source = eligibilitySourceUrl(h.eligibilityEvidence?.url);
  const excerpt = source ? h.eligibilityEvidence?.text.trim() || undefined : undefined;
  const label = eligible === "yes"
    ? openToLabel(country)
    : eligible === "no"
      ? notOpenToLabel(country)
      : (country === "Canada" && canadaEligibilityCaveat(h)) || "Eligibility not confirmed";
  const tone = eligible === "yes" ? "good" : eligible === "no" ? "bad" : "neutral";
  return {
    label,
    tone,
    excerpt,
    link: excerpt ? source : eligibilitySourceUrl(h.url),
  } as const;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

// Theme words that only repeat what a status tag on the same card already says.
const ECHOES: Record<string, string[]> = {
  online: ["online", "virtual", "remote"],
  openended: ["open", "openended", "anystack", "opentheme", "openinnovation"],
  hybrid: ["hybrid"],
};

/** Format, lock-in and team rules, then themes that don't repeat a tag. */
export function cardTags(h: Taggable, maxThemes = 3): Tag[] {
  const tags: Tag[] = [];
  if (h.format === "online") tags.push({ label: "Online", tone: "good" });
  else if (h.format === "hybrid")
    tags.push({ label: "Hybrid", tone: "neutral" });
  else if (h.format === "in_person")
    tags.push({
      label: h.location ? `In person · ${h.location}` : "In person",
      tone: "bad",
    });
  if (h.requiredPlatform)
    tags.push({ label: `Requires ${h.requiredPlatform}`, tone: "bad" });
  else if (h.openEnded === "yes")
    tags.push({ label: "Open-ended", tone: "good" });
  if (h.teamRules) tags.push({ label: h.teamRules, tone: "neutral" });

  const seen = new Set(tags.map((t) => norm(t.label)));
  for (const key of [...seen]) for (const e of ECHOES[key] ?? []) seen.add(e);

  let themes = 0;
  for (const raw of h.themes) {
    const label = raw.trim();
    const key = norm(label);
    if (!key || seen.has(key)) continue;
    if (themes >= maxThemes) break;
    seen.add(key);
    tags.push({ label, tone: "theme" });
    themes++;
  }
  return tags;
}

const SITE_LABELS: Record<string, string> = {
  devpost: "Devpost",
  mlh: "MLH",
  luma: "Luma",
  devfolio: "Devfolio",
  dorahacks: "DoraHacks",
  starfield: "lablab.ai",
};

/** Display name for a source id ("mlh" becomes "MLH"). */
export function siteLabel(site: string) {
  return SITE_LABELS[site] ?? site;
}

export const SORTS = [
  { id: "fit", label: "Best fit" },
  { id: "deadline", label: "Closing soon" },
  { id: "prize", label: "Biggest prize" },
  { id: "newest", label: "Newest found" },
] as const;
export type SortId = (typeof SORTS)[number]["id"];

type Sortable = {
  score: number;
  deadlineAt?: number;
  prizeTotalUsd?: number;
  firstSeenAt: number;
};

/**
 * Sort a copy of `rows`. Ties (and rows missing the sorted field, which go
 * last) fall back to fit score, so the order is always stable and sensible.
 */
export function sortRows<T extends Sortable>(rows: T[], sort: SortId): T[] {
  const byFit = (a: T, b: T) => b.score - a.score;
  const cmp: Record<SortId, (a: T, b: T) => number> = {
    fit: byFit,
    deadline: (a, b) =>
      (a.deadlineAt ?? Infinity) - (b.deadlineAt ?? Infinity) || byFit(a, b),
    prize: (a, b) =>
      (b.prizeTotalUsd ?? -1) - (a.prizeTotalUsd ?? -1) || byFit(a, b),
    newest: (a, b) => b.firstSeenAt - a.firstSeenAt || byFit(a, b),
  };
  return [...rows].sort(cmp[sort]);
}
