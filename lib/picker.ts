// The first-visit "pick 3 you'd enter" prompt: when it is offered and which
// hackathons it offers. Pure, so it is easy to unit test.

import { eligibleFor } from "./cards";

/** Picks that complete the prompt. */
export const PICK_GOAL = 3;
/** Hackathons offered to pick from. */
export const PICK_OFFERS = 6;
/** Only the best-ranked open matches are considered at all. */
const POOL = 24;

type Offerable = {
  _id: string;
  score: number;
  themes: string[];
  prizeTotalUsd?: number;
  format: string;
  requiredPlatform?: string;
  deadlineAt?: number;
  myStatus?: string;
  canadaEligible: string;
  eligible?: string;
};

export type PrizeBand = "none" | "small" | "mid" | "big";

/** Rough prize size, so the offers are not all the same kind of money. */
export function prizeBand(usd: number | undefined): PrizeBand {
  if (!usd) return "none";
  if (usd < 5_000) return "small";
  if (usd < 25_000) return "mid";
  return "big";
}

/** A format worth offering as a contrast; "unknown" is not one. */
const isFormat = (f: string) =>
  f === "online" || f === "hybrid" || f === "in_person";

const themeKey = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * A varied handful of the visitor's current matches to pick from: different
 * themes, prize sizes and formats, not simply the top of the list (which
 * tends to be six of the same thing, and would teach very little).
 *
 * Starts from the best match, then keeps adding whichever remaining one
 * brings the most that is not on offer yet; ties go to the better fit. Only
 * open hackathons the visitor could enter and has not reacted to qualify.
 * Returned best fit first. Empty when there is too little to choose from.
 */
export function pickerOffers<T extends Offerable>(
  rows: T[],
  now: number,
  count = PICK_OFFERS,
): T[] {
  const open = rows
    .filter(
      (h) =>
        !h.myStatus &&
        eligibleFor(h) !== "no" &&
        (h.deadlineAt === undefined || h.deadlineAt > now),
    )
    .sort((a, b) => b.score - a.score);
  const pool = open.slice(0, POOL);
  // The top of the list is often all one format. Bring in the best match of
  // each format it lacks, so "online or in person" can be part of the choice.
  for (const h of open.slice(POOL)) {
    if (isFormat(h.format) && !pool.some((p) => p.format === h.format))
      pool.push(h);
  }
  // Picking three out of three (or fewer) is not a choice.
  if (pool.length <= PICK_GOAL) return [];

  const themes = new Set<string>();
  const bands = new Set<PrizeBand>();
  const formats = new Set<string>();
  const lockIns = new Set<boolean>();
  const chosen = new Set<T>();
  const take = (h: T) => {
    chosen.add(h);
    h.themes.forEach((t) => themes.add(themeKey(t)));
    bands.add(prizeBand(h.prizeTotalUsd));
    formats.add(h.format);
    lockIns.add(Boolean(h.requiredPlatform));
  };
  const novelty = (h: T, rank: number) => {
    const keys = h.themes.map(themeKey).filter(Boolean);
    const fresh = keys.filter((k) => !themes.has(k)).length;
    return (
      (keys.length ? (2 * fresh) / keys.length : 0) +
      (bands.has(prizeBand(h.prizeTotalUsd)) ? 0 : 1.5) +
      (isFormat(h.format) && !formats.has(h.format) ? 3 : 0) +
      (lockIns.has(Boolean(h.requiredPlatform)) ? 0 : 0.5) -
      // Among equally novel ones, the better fit wins.
      rank * 0.05
    );
  };

  take(pool[0]);
  while (chosen.size < Math.min(count, pool.length)) {
    let best: T | undefined;
    let bestScore = -Infinity;
    pool.forEach((h, rank) => {
      if (chosen.has(h)) return;
      const n = novelty(h, rank);
      if (n > bestScore) {
        best = h;
        bestScore = n;
      }
    });
    take(best!);
  }
  return pool.filter((h) => chosen.has(h));
}

/**
 * Whether to offer the prompt to this visitor.
 * - "off": they finished or skipped it before (remembered per browser), they
 *   have reacted to something already, picks would teach nothing (Supermemory
 *   is not connected), or there is too little to choose from.
 * - "wait": not known yet; the page is still loading.
 * - "offer": a first-time visitor with matches to choose from.
 */
export function pickerDecision(v: {
  /** Finished or skipped before, in this browser. */
  settled: boolean;
  /** Reactions are being learned from; undefined while loading. */
  learning: boolean | undefined;
  /** Likes, entries and dismissals so far; undefined while loading. */
  reactions: number | undefined;
  /** How many hackathons could be offered; undefined while loading. */
  offers: number | undefined;
}): "off" | "wait" | "offer" {
  if (v.settled || v.learning === false) return "off";
  if (v.reactions !== undefined && v.reactions > 0) return "off";
  if (v.offers !== undefined && v.offers <= PICK_GOAL) return "off";
  if (v.learning === undefined || v.reactions === undefined || v.offers === undefined)
    return "wait";
  return "offer";
}

/** "AI · $15k · Online · 15d left": what sets one offer apart from the next. */
export function offerFacts(
  h: Pick<Offerable, "themes" | "prizeTotalUsd" | "format" | "deadlineAt"> & {
    location?: string;
  },
  now: number,
): string[] {
  const facts: string[] = [];
  const theme = h.themes.map((t) => t.trim()).find(Boolean);
  if (theme) facts.push(theme);
  if (h.prizeTotalUsd)
    facts.push(
      h.prizeTotalUsd >= 1_000_000
        ? `$${(h.prizeTotalUsd / 1_000_000).toFixed(1)}M`
        : h.prizeTotalUsd >= 1_000
          ? `$${Math.round(h.prizeTotalUsd / 1_000)}k`
          : `$${h.prizeTotalUsd}`,
    );
  if (h.format === "online") facts.push("Online");
  else if (h.format === "hybrid") facts.push("Hybrid");
  else if (h.format === "in_person") {
    const place = h.location?.split(",")[0].trim();
    facts.push(place ? `In person, ${place}` : "In person");
  }
  if (h.deadlineAt !== undefined && now > 0) {
    const days = Math.floor((h.deadlineAt - now) / 86_400_000);
    facts.push(days >= 1 ? `${days}d left` : "Closes today");
  }
  return facts;
}
