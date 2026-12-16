"use client";

export type FilterState = {
  q: string;
  onlineOnly: boolean;
  canadaOnly: boolean;
  bigPrizes: boolean;
  enoughTime: boolean;
};

export const NO_FILTERS: FilterState = {
  q: "",
  onlineOnly: false,
  canadaOnly: false,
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
    if (f.canadaOnly && h.canadaEligible !== "yes") return false;
    if (f.bigPrizes && (h.prizeTotalUsd ?? 0) < 1000) return false;
    if (f.enoughTime && (!h.deadlineAt || h.deadlineAt - now < 7 * 86_400_000))
      return false;
    return true;
  });
}

export function Filters({
  value,
  onChange,
}: {
  value: FilterState;
  onChange: (f: FilterState) => void;
}) {
  const chips: { key: keyof Omit<FilterState, "q">; label: string }[] = [
    { key: "onlineOnly", label: "Online" },
    { key: "canadaOnly", label: "Open to Canada" },
    { key: "bigPrizes", label: "$1k+ prizes" },
    { key: "enoughTime", label: "7+ days left" },
  ];
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
      <div className="relative min-w-0 flex-1">
        <svg
          viewBox="0 0 16 16"
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3.5 3.5" />
        </svg>
        <input
          value={value.q}
          onChange={(e) => onChange({ ...value, q: e.target.value })}
          placeholder="Search names, themes, organizers"
          className="w-full rounded-md border border-line bg-panel/80 py-2.5 pr-3 pl-9 text-sm outline-none placeholder:text-zinc-600 focus:border-signal/60"
        />
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {chips.map((c) => (
          <button
            key={c.key}
            onClick={() => onChange({ ...value, [c.key]: !value[c.key] })}
            aria-pressed={value[c.key]}
            className={`hud shrink-0 rounded-md border px-3 py-2.5 whitespace-nowrap transition ${
              value[c.key]
                ? "border-signal/60 bg-signal/10 text-signal"
                : "border-line text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}
