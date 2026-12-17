"use client";

import { openToLabel } from "@/convex/lib/countries";
import { SORTS, type SortId } from "@/lib/cards";
import {
  NO_FILTERS,
  activeFilterCount,
  applyFilters,
  type FilterState,
} from "@/lib/filters";
import { ChevronIcon, SearchIcon, XIcon } from "./icons";

export { NO_FILTERS, activeFilterCount, applyFilters, type FilterState };

type Chip = { key: keyof Omit<FilterState, "q">; label: string };

export function Filters({
  value,
  onChange,
  country,
}: {
  value: FilterState;
  onChange: (f: FilterState) => void;
  /** The visitor's country; undefined until their preferences have loaded. */
  country: string | undefined;
}) {
  const chips: Chip[] = [
    { key: "onlineOnly", label: "Online" },
    {
      key: "eligibleOnly",
      label: country ? openToLabel(country) : "Open to you",
    },
    { key: "bigPrizes", label: "$1k+ prizes" },
    { key: "enoughTime", label: "7+ days left" },
  ];
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-faint" />
        <input
          type="search"
          value={value.q}
          onChange={(e) => onChange({ ...value, q: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Escape" && value.q) onChange({ ...value, q: "" });
          }}
          aria-label="Search hackathons"
          placeholder="Search names, themes, organizers"
          enterKeyHint="search"
          className="field bg-panel/80 pr-10 pl-9 [&::-webkit-search-cancel-button]:hidden"
        />
        {value.q && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onChange({ ...value, q: "" })}
            className="absolute top-1/2 right-1 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-mute transition hover:bg-white/5 hover:text-zinc-50"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div
        role="group"
        aria-label="Quick filters"
        className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:px-0.5"
      >
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onChange({ ...value, [c.key]: !value[c.key] })}
            aria-pressed={value[c.key]}
            className={`btn hud shrink-0 ${value[c.key] ? "btn-on" : "text-zinc-300"}`}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** "12 of 18 shown", a way to clear filters, and the sort order. */
export function ResultsBar({
  loading,
  shown,
  total,
  noun,
  filtersActive,
  onClear,
  sort,
  onSort,
}: {
  loading: boolean;
  shown: number;
  total: number;
  noun: string;
  filtersActive: number;
  onClear: () => void;
  sort: SortId;
  onSort: (s: SortId) => void;
}) {
  return (
    <div className="mt-3 mb-4 flex min-h-9 flex-wrap items-center gap-x-3 gap-y-2">
      <p className="hud text-mute" aria-live="polite">
        {loading ? (
          "Reading the radar…"
        ) : (
          <>
            <span className="text-zinc-100">{shown}</span>
            {shown !== total && <> of {total}</>} {noun}
            {filtersActive > 0 && (
              <>
                {" "}
                · {filtersActive} {filtersActive === 1 ? "filter" : "filters"}
              </>
            )}
          </>
        )}
      </p>
      {filtersActive > 0 && (
        <button
          type="button"
          onClick={onClear}
          className="hud rounded-sm text-signal underline-offset-4 hover:underline"
        >
          Clear
        </button>
      )}
      <label className="hud ml-auto flex items-center gap-2 text-mute">
        Sort
        <span className="relative">
          <select
            value={sort}
            onChange={(e) => onSort(e.target.value as SortId)}
            className="hud h-9 appearance-none rounded-md border border-edge bg-panel py-0 pr-8 pl-3 text-zinc-100 transition hover:border-signal/55"
          >
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <ChevronIcon className="pointer-events-none absolute top-1/2 right-2.5 h-3 w-3 -translate-y-1/2 text-mute" />
        </span>
      </label>
    </div>
  );
}
