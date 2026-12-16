"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { HackathonCard } from "./components/HackathonCard";
import {
  CalendarFeed,
  EmailAlerts,
  Learned,
  Preferences,
  ScrapeLog,
} from "./components/Sidebar";
import {
  Filters,
  NO_FILTERS,
  applyFilters,
  type FilterState,
} from "./components/Filters";
import { Intro, useIntro } from "./components/Intro";
import { useGreatFitNotifications } from "./components/notify";
import { timeAgo, useNow } from "./components/hooks";
import { VisitorProvider, useVisitorId } from "./components/visitor";

const VIEWS = [
  { id: "matches", label: "Matches" },
  { id: "liked", label: "Liked" },
  { id: "entered", label: "Entered" },
  { id: "dismissed", label: "Dismissed" },
] as const;
type View = (typeof VIEWS)[number]["id"];

export default function Home() {
  return (
    <VisitorProvider>
      <Radar />
    </VisitorProvider>
  );
}

function Radar() {
  const visitorId = useVisitorId();
  const [view, setView] = useState<View>("matches");
  const hackathons = useQuery(
    api.hackathons.list,
    visitorId ? { view, visitorId } : "skip",
  );
  const viewer = useQuery(
    api.hackathons.viewerState,
    visitorId ? { visitorId } : "skip",
  );
  const markAllSeen = useMutation(api.hackathons.markAllSeen);
  const scanNow = useAction(api.scrape.scanNow);
  const now = useNow(1000);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [actions, setActions] = useState(0);
  const [filters, setFilters] = useState<FilterState>(NO_FILTERS);
  const intro = useIntro();
  const status = useQuery(api.scrapeState.status);

  // Freeze "last looked" at the moment the page opened, so items stay marked
  // new for this visit. Anything that arrives live while open is new too.
  const baseline = useRef<number | null>(null);
  const [baselineAt, setBaselineAt] = useState<number | null>(null);
  useEffect(() => {
    if (viewer && visitorId && baseline.current === null) {
      // First visit: treat anything found in the last day as new.
      const at = viewer.lastSeenAt ?? Date.now() - 24 * 60 * 60 * 1000;
      baseline.current = at;
      setBaselineAt(at);
      if (viewer.lastSeenAt === null) void markAllSeen({ visitorId });
    }
  }, [viewer, visitorId, markAllSeen]);

  // Leaving the tab counts as having looked.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden")
        if (visitorId) void markAllSeen({ visitorId });
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [markAllSeen, visitorId]);

  const newIds = useMemo(() => {
    if (!hackathons || baselineAt === null) return new Set<string>();
    return new Set(
      hackathons.filter((h) => h.firstSeenAt > baselineAt).map((h) => h._id),
    );
  }, [hackathons, baselineAt]);

  // `now` ticks every second; filtering only needs hour precision.
  const hourNow = Math.floor(now / 3_600_000) * 3_600_000;
  const sorted = useMemo(() => {
    if (!hackathons) return undefined;
    const rows = applyFilters(hackathons, filters, hourNow);
    // New matches float to the top of the Matches view.
    if (view !== "matches") return rows;
    return [...rows].sort(
      (a, b) => Number(newIds.has(b._id)) - Number(newIds.has(a._id)),
    );
  }, [hackathons, newIds, view, filters, hourNow]);

  const stats = useMemo(() => {
    if (!hackathons || view !== "matches") return null;
    const topPrize = Math.max(
      0,
      ...hackathons.map((h) => h.prizeTotalUsd ?? 0),
    );
    return {
      open: hackathons.length,
      great: hackathons.filter((h) => h.score >= 110).length,
      topPrize,
    };
  }, [hackathons, view]);
  const lastScan = status?.runs.find((r) => r.status === "ok")?.startedAt;
  const notify = useGreatFitNotifications(
    view === "matches" ? hackathons : undefined,
    newIds,
  );

  return (
    <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
      <header className="flex flex-wrap items-center gap-4">
        <RadarLogo />
        <div className="mr-auto">
          <h1 className="text-xl font-semibold tracking-tight">
            Hackathon Radar
          </h1>
          <p className="text-sm text-zinc-400">
            Hackathons that fit you, ranked and explained. New matches appear
            live.{" "}
            <button
              onClick={intro.show}
              className="text-zinc-300 underline decoration-zinc-600 underline-offset-2 hover:text-white"
            >
              How it works
            </button>
          </p>
        </div>
        {lastScan && (
          <span className="hidden items-center gap-2 text-xs text-zinc-500 sm:flex">
            <span className="relative flex h-2 w-2">
              <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            Live · scanned {timeAgo(lastScan, now)}
          </span>
        )}
        {notify.supported && (
          <button
            onClick={() => void notify.toggle()}
            title="Browser notification when a new great fit appears while this tab is open"
            className={`rounded-xl border px-3 py-2 text-sm transition ${
              notify.enabled
                ? "border-emerald-500/60 bg-emerald-500/10 text-emerald-200"
                : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"
            }`}
          >
            {notify.enabled ? "🔔 Alerts on" : "🔕 Alert me"}
          </button>
        )}
        <button
          disabled={scanning}
          onClick={async () => {
            setScanning(true);
            setScanNote(null);
            try {
              const r = await scanNow({});
              if (!r.started) setScanNote(r.reason ?? "Scan skipped");
            } catch (e) {
              setScanNote(e instanceof Error ? e.message : "Scan failed");
            } finally {
              setScanning(false);
            }
          }}
          className="flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-medium transition hover:border-emerald-500/60 disabled:opacity-60"
        >
          <span
            className={`h-2 w-2 rounded-full bg-emerald-400 ${scanning ? "ping-soft" : ""}`}
          />
          {scanning ? "Scanning…" : "Scan now"}
        </button>
      </header>
      {scanNote && (
        <p className="mt-2 text-right text-xs text-zinc-500">{scanNote}</p>
      )}

      <div className="mt-6">
        <Intro open={intro.open} onClose={intro.close} />
      </div>
      {stats && (
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Open matches" value={String(stats.open)} />
          <Stat
            label="Great fits"
            value={String(stats.great)}
            hint="score 110+"
          />
          <Stat
            label="New for you"
            value={String(newIds.size)}
            accent={newIds.size > 0}
          />
          <Stat
            label="Biggest prize pool"
            value={stats.topPrize ? `$${stats.topPrize.toLocaleString()}` : "—"}
          />
        </div>
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_320px]">
        <main>
          <nav className="mb-4 flex items-center gap-1 border-b border-zinc-800">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                onClick={() => setView(v.id)}
                className={`-mb-px border-b-2 px-3 py-2 text-sm transition ${
                  view === v.id
                    ? "border-emerald-400 text-zinc-50"
                    : "border-transparent text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {v.label}
              </button>
            ))}
          </nav>

          <Filters value={filters} onChange={setFilters} />

          {newIds.size > 0 && view === "matches" && (
            <div className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm">
              <span className="relative flex h-2.5 w-2.5">
                <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
              <span className="text-emerald-100">
                <strong>{newIds.size}</strong> new{" "}
                {newIds.size === 1 ? "match" : "matches"} since you last looked
              </span>
              <button
                onClick={async () => {
                  if (visitorId) await markAllSeen({ visitorId });
                  baseline.current = Date.now();
                  setBaselineAt(Date.now());
                }}
                className="ml-auto text-xs text-emerald-300 hover:text-emerald-100"
              >
                Mark all seen
              </button>
            </div>
          )}

          {sorted === undefined ? (
            <div className="grid gap-4 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-56 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/40"
                />
              ))}
            </div>
          ) : sorted.length === 0 ? (
            hackathons && hackathons.length > 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 py-14 text-center text-sm text-zinc-400">
                Nothing matches these filters.{" "}
                <button
                  onClick={() => setFilters(NO_FILTERS)}
                  className="text-emerald-300 hover:underline"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <EmptyState view={view} />
            )
          ) : (
            <div className="grid items-start gap-4 md:grid-cols-2">
              {sorted.map((h, i) => (
                <div
                  key={h._id}
                  onClickCapture={() => setActions((n) => n + 1)}
                >
                  <HackathonCard
                    h={h}
                    isNew={newIds.has(h._id)}
                    now={now}
                    index={i}
                  />
                </div>
              ))}
            </div>
          )}
        </main>

        <aside className="grid content-start gap-4">
          <Preferences />
          <Learned refreshKey={Math.floor(actions / 3)} />
          <EmailAlerts />
          <CalendarFeed />
          <ScrapeLog now={now} />
        </aside>
      </div>

      <footer className="mt-12 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-zinc-600">
        <span>
          Built for Build Break with Convex, Firecrawl, Supermemory and Sentry.
        </span>
        <a
          href="https://github.com/Robertg761/hackathon-radar"
          className="hover:text-zinc-300"
          target="_blank"
          rel="noreferrer"
        >
          Source on GitHub
        </a>
      </footer>
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border px-4 py-3 ${
        accent
          ? "border-emerald-500/40 bg-emerald-500/10"
          : "border-zinc-800 bg-zinc-900/40"
      }`}
    >
      <div
        className={`font-mono text-xl font-semibold ${accent ? "text-emerald-200" : "text-zinc-50"}`}
      >
        {value}
      </div>
      <div className="text-xs text-zinc-500">
        {label}
        {hint && <span className="text-zinc-600"> · {hint}</span>}
      </div>
    </div>
  );
}

function EmptyState({ view }: { view: View }) {
  const text =
    view === "matches"
      ? "No matches yet. Hit Scan now, or wait for the next scheduled scan."
      : `Nothing ${view} yet.`;
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-zinc-800 py-20 text-center">
      <RadarLogo size={56} />
      <p className="mt-4 text-sm text-zinc-400">{text}</p>
    </div>
  );
}

function RadarLogo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
      <defs>
        <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#34d399" stopOpacity="0" />
          <stop offset="1" stopColor="#34d399" stopOpacity="0.55" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill="#0b1210" stroke="#1f3b31" />
      <circle cx="20" cy="20" r="12" fill="none" stroke="#1f3b31" />
      <circle cx="20" cy="20" r="6" fill="none" stroke="#1f3b31" />
      <g className="radar-sweep">
        <path d="M20 20 L38 20 A18 18 0 0 0 32.7 7.3 Z" fill="url(#sweep)" />
      </g>
      <circle cx="27" cy="13" r="1.8" fill="#34d399" />
      <circle cx="13" cy="25" r="1.4" fill="#34d399" opacity="0.7" />
    </svg>
  );
}
