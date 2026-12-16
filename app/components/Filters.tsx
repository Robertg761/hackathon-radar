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
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="relative min-w-[200px] flex-1">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-500">
          ⌕
        </span>
        <input
          value={value.q}
          onChange={(e) => onChange({ ...value, q: e.target.value })}
          placeholder="Search names, themes, organizers"
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900/60 py-2 pr-3 pl-8 text-sm outline-none placeholder:text-zinc-600 focus:border-zinc-600"
        />
      </div>
      {chips.map((c) => (
        <button
          key={c.key}
          onClick={() => onChange({ ...value, [c.key]: !value[c.key] })}
          aria-pressed={value[c.key]}
          className={`rounded-full border px-3 py-1.5 text-xs transition ${
            value[c.key]
              ? "border-emerald-400/60 bg-emerald-400/10 text-emerald-200"
              : "border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
          }`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
