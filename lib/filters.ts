// Which rows the filter chips and the search box keep. Pure, so it is easy
// to unit test.

import { eligibleFor } from "./cards";

export type FilterState = {
  q: string;
  onlineOnly: boolean;
  eligibleOnly: boolean;
  bigPrizes: boolean;
  enoughTime: boolean;
};

export const NO_FILTERS: FilterState = {
  q: "",
  onlineOnly: false,
  eligibleOnly: false,
  bigPrizes: false,
  enoughTime: false,
};

type Filterable = {
  name: string;
  organizer?: string;
  tagline?: string;
  themes: string[];
  format: string;
  canadaEligible: string;
  eligible?: string;
  prizeTotalUsd?: number;
  deadlineAt?: number;
};

export function applyFilters<T extends Filterable>(
  rows: T[],
  f: FilterState,
  now: number,
) {
  const q = f.q.trim().toLowerCase();
  return rows.filter((h) => {
    if (q) {
      const hay = [h.name, h.organizer, h.tagline, ...h.themes]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (f.onlineOnly && h.format !== "online" && h.format !== "hybrid")
      return false;
    if (f.eligibleOnly && eligibleFor(h) !== "yes") return false;
    if (f.bigPrizes && (h.prizeTotalUsd ?? 0) < 1000) return false;
    if (f.enoughTime && (!h.deadlineAt || h.deadlineAt - now < 7 * 86_400_000))
      return false;
    return true;
  });
}

export function activeFilterCount(f: FilterState) {
  return (
    Number(f.q.trim() !== "") +
    Number(f.onlineOnly) +
    Number(f.eligibleOnly) +
    Number(f.bigPrizes) +
    Number(f.enoughTime)
  );
}
