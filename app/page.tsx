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
import { RadarScope } from "./components/RadarScope";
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
  // Matches always load: they drive the radar and the headline stats.
  const matches = useQuery(
    api.hackathons.list,
    visitorId ? { view: "matches", visitorId } : "skip",
  );
  const other = useQuery(
    api.hackathons.list,
    visitorId && view !== "matches" ? { view, visitorId } : "skip",
  );
  const hackathons = view === "matches" ? matches : other;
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
    if (!matches || baselineAt === null) return new Set<string>();
    return new Set(
      matches.filter((h) => h.firstSeenAt > baselineAt).map((h) => h._id),
    );
  }, [matches, baselineAt]);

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
    if (!matches) return null;
    const topPrize = Math.max(0, ...matches.map((h) => h.prizeTotalUsd ?? 0));
    return {
      open: matches.length,
      great: matches.filter((h) => h.score >= 110).length,
      topPrize,
    };
  }, [matches]);
  const lastScan = status?.runs.find((r) => r.status === "ok")?.startedAt;
  const notify = useGreatFitNotifications(matches, newIds);

  const closest = useMemo(() => {
    if (!matches || now === 0) return undefined;
    const upcoming = matches
      .filter((h) => h.deadlineAt && h.deadlineAt > now && h.score >= 80)
      .sort((a, b) => a.deadlineAt! - b.deadlineAt!);
    return upcoming[0];
  }, [matches, now]);

  // A toast for each match that arrives while the page is open.
  const known = useRef<Set<string> | null>(null);
  const [toasts, setToasts] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!matches) return;
    if (known.current === null) {
      known.current = new Set(matches.map((h) => h._id));
      return;
    }
    const fresh = matches.filter((h) => !known.current!.has(h._id));
    fresh.forEach((h) => known.current!.add(h._id));
    if (fresh.length === 0) return;
    queueMicrotask(() =>
      setToasts((t) =>
        [
          ...t,
          ...fresh.slice(0, 3).map((h) => ({ id: h._id, name: h.name })),
        ].slice(-3),
      ),
    );
    const ids = fresh.map((h) => h._id);
    setTimeout(
      () => setToasts((t) => t.filter((x) => !ids.some((i) => i === x.id))),
      7000,
    );
  }, [matches]);

  const locate = (id: string) => {
    const el = document.getElementById(`card-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.remove("locate");
    void el.offsetWidth;
    el.classList.add("locate");
  };

  const runScan = async () => {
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
  };

  return (
    <div className="mx-auto max-w-[1360px] px-4 pb-10 sm:px-8">
      <header className="flex items-center gap-3 border-b border-line py-4">
        <RadarLogo />
        <div className="mr-auto leading-none">
          <span className="font-display text-[15px] font-bold tracking-tight sm:text-base">
            HACKATHON<span className="text-signal"> RADAR</span>
          </span>
          <span className="hud mt-1 hidden text-zinc-500 sm:block">
            Signal over noise · {SOURCE_COUNT} sources
          </span>
        </div>
        <button
          onClick={intro.show}
          className="hud hidden rounded-md px-3 py-2 text-zinc-400 transition hover:text-zinc-100 sm:block"
        >
          How it works
        </button>
        {notify.supported && (
          <button
            onClick={() => void notify.toggle()}
            title="Browser notification when a new great fit appears while this tab is open"
            className={`hud rounded-md border px-3 py-2 transition ${
              notify.enabled
                ? "border-signal/60 bg-signal/10 text-signal"
                : "border-line text-zinc-300 hover:border-zinc-500"
            }`}
          >
            {notify.enabled ? "Alerts on" : "Alert me"}
          </button>
        )}
      </header>

      <section className="grid items-center gap-6 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-12 md:py-12">
        <div className="mx-auto w-full max-w-[460px] md:order-2">
          <RadarScope
            blips={matches}
            newIds={newIds}
            now={now}
            onSelect={locate}
          />
          <p className="hud mt-3 text-center text-zinc-600">
            Closer = better fit · clockwise = more time
          </p>
        </div>
        <div>
          <p className="hud flex items-center gap-2 text-signal">
            <span className="relative flex h-2 w-2">
              <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-signal" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-signal" />
            </span>
            Live{lastScan ? ` · last scan ${timeAgo(lastScan, now)}` : ""}
          </p>
          <h1 className="mt-4 font-display text-[34px] leading-[1.05] font-bold tracking-tight text-balance sm:text-5xl lg:text-[58px]">
            {stats ? (
              <>
                <span key={stats.great} className="count-flash text-signal">
                  {stats.great}
                </span>{" "}
                great {stats.great === 1 ? "fit" : "fits"} on your radar.
              </>
            ) : (
              "Hackathons that fit you, found live."
            )}
          </h1>
          <p className="mt-4 max-w-xl text-base text-zinc-400 sm:text-lg">
            {stats
              ? `Out of ${stats.open} open hackathons`
              : "Every open hackathon"}{" "}
            from Devpost, MLH, Luma, Devfolio, DoraHacks and lablab.ai, ranked
            for you with every point explained. It learns your taste as you go.
            No login.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              disabled={scanning}
              onClick={runScan}
              className="group flex items-center gap-2.5 rounded-md bg-signal px-5 py-3 font-display text-sm font-bold text-ink shadow-[0_0_30px_-6px_rgba(92,255,176,0.7)] transition hover:shadow-[0_0_40px_-4px_rgba(92,255,176,0.9)] disabled:opacity-70"
            >
              <span
                className={`h-2 w-2 rounded-full bg-ink ${scanning ? "ping-soft" : ""}`}
              />
              {scanning ? "SCANNING…" : "SCAN NOW"}
            </button>
            <a
              href="#matches"
              className="rounded-md border border-line px-5 py-3 font-display text-sm font-bold text-zinc-200 transition hover:border-signal/50"
            >
              SEE MATCHES
            </a>
            {scanNote && (
              <span className="text-xs text-zinc-500">{scanNote}</span>
            )}
          </div>
          {stats && (
            <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-4">
              <Stat label="Open" value={String(stats.open)} />
              <Stat
                label="New for you"
                value={String(newIds.size)}
                accent={newIds.size > 0}
              />
              <Stat
                label="Top prize pool"
                value={
                  stats.topPrize
                    ? `$${Math.round(stats.topPrize / 1000)}k`
                    : "—"
                }
              />
              <Stat
                label="Next deadline"
                value={
                  closest?.deadlineAt
                    ? `${Math.ceil((closest.deadlineAt - now) / 86_400_000)}d`
                    : "—"
                }
                warn
                title={closest?.name}
              />
            </dl>
          )}
        </div>
      </section>

      <Intro open={intro.open} onClose={intro.close} />

      <div
        id="matches"
        className="grid scroll-mt-4 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px]"
      >
        <main className="min-w-0">
          <nav className="mb-4 flex items-center gap-1 overflow-x-auto border-b border-line">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                onClick={() => setView(v.id)}
                className={`hud -mb-px shrink-0 border-b-2 px-3 py-3 transition ${
                  view === v.id
                    ? "border-signal text-zinc-50"
                    : "border-transparent text-zinc-500 hover:text-zinc-300"
                }`}
              >
                {v.label}
                {v.id === "matches" && stats ? (
                  <span className="ml-1.5 text-signal">{stats.open}</span>
                ) : null}
              </button>
            ))}
          </nav>

          <Filters value={filters} onChange={setFilters} />

          {newIds.size > 0 && view === "matches" && (
            <div className="mb-4 flex items-center gap-3 rounded-md border border-signal/35 bg-signal/[0.07] px-4 py-3 text-sm">
              <span className="relative flex h-2.5 w-2.5">
                <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-signal" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-signal" />
              </span>
              <span className="text-zinc-100">
                <strong className="text-signal">
                  {newIds.size} new {newIds.size === 1 ? "signal" : "signals"}
                </strong>{" "}
                since you last looked
              </span>
              <button
                onClick={async () => {
                  if (visitorId) await markAllSeen({ visitorId });
                  baseline.current = Date.now();
                  setBaselineAt(Date.now());
                }}
                className="hud ml-auto shrink-0 whitespace-nowrap text-signal/80 hover:text-signal"
              >
                Mark seen
              </button>
            </div>
          )}

          {sorted === undefined ? (
            <div className="grid gap-4 xl:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-60 animate-pulse rounded-md border border-line bg-panel/60"
                />
              ))}
            </div>
          ) : sorted.length === 0 ? (
            hackathons && hackathons.length > 0 ? (
              <div className="rounded-md border border-dashed border-line py-14 text-center text-sm text-zinc-400">
                Nothing matches these filters.{" "}
                <button
                  onClick={() => setFilters(NO_FILTERS)}
                  className="text-signal hover:underline"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <EmptyState view={view} />
            )
          ) : (
            <div className="grid items-start gap-4 xl:grid-cols-2">
              {sorted.map((h, i) => (
                <div
                  key={h._id}
                  id={`card-${h._id}`}
                  className="rounded-md"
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

      <div className="pointer-events-none fixed right-4 bottom-4 z-50 grid gap-2">
        {toasts.map((t) => (
          <button
            key={t.id}
            onClick={() => locate(t.id)}
            className="card-in pointer-events-auto flex max-w-xs items-center gap-3 rounded-md border border-signal/50 bg-ink/95 px-4 py-3 text-left shadow-[0_0_30px_-8px_rgba(92,255,176,0.6)] backdrop-blur"
          >
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-signal" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-signal" />
            </span>
            <span>
              <span className="hud block text-signal">New signal</span>
              <span className="line-clamp-1 text-sm text-zinc-100">
                {t.name}
              </span>
            </span>
          </button>
        ))}
      </div>

      <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <span className="hud text-zinc-600">
          Built for Build Break · Convex · Firecrawl · Supermemory · Sentry
        </span>
        <a
          href="https://github.com/Robertg761/hackathon-radar"
          className="hud text-zinc-500 hover:text-signal"
          target="_blank"
          rel="noreferrer"
        >
          Source on GitHub ↗
        </a>
      </footer>
    </div>
  );
}

const SOURCE_COUNT = 6;

function Stat({
  label,
  value,
  accent,
  warn,
  title,
}: {
  label: string;
  value: string;
  accent?: boolean;
  warn?: boolean;
  title?: string;
}) {
  return (
    <div className="bg-ink/90 px-4 py-3" title={title}>
      <dt className="hud text-zinc-500">{label}</dt>
      <dd
        key={value}
        className={`count-flash mt-1 font-mono text-2xl font-semibold ${
          accent ? "text-signal" : warn ? "text-amber" : "text-zinc-50"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

function EmptyState({ view }: { view: View }) {
  const text =
    view === "matches"
      ? "No matches yet. Hit Scan now, or wait for the next scheduled scan."
      : `Nothing ${view} yet.`;
  return (
    <div className="grid place-items-center rounded-md border border-dashed border-line py-20 text-center">
      <RadarLogo size={56} />
      <p className="mt-4 text-sm text-zinc-400">{text}</p>
    </div>
  );
}

function RadarLogo({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden
      className="shrink-0"
    >
      <circle
        cx="20"
        cy="20"
        r="18.5"
        fill="#07110e"
        stroke="#5cffb0"
        strokeOpacity="0.5"
      />
      <circle
        cx="20"
        cy="20"
        r="12"
        fill="none"
        stroke="#5cffb0"
        strokeOpacity="0.25"
      />
      <circle
        cx="20"
        cy="20"
        r="5.5"
        fill="none"
        stroke="#5cffb0"
        strokeOpacity="0.25"
      />
      <g className="sweep">
        <path
          d="M20 20 L20 1.5 A18.5 18.5 0 0 1 36 11 Z"
          fill="#5cffb0"
          fillOpacity="0.35"
        />
        <line
          x1="20"
          y1="20"
          x2="36"
          y2="11"
          stroke="#5cffb0"
          strokeWidth="1.2"
        />
      </g>
      <circle cx="27" cy="13" r="2" fill="#5cffb0" />
      <circle cx="12.5" cy="25" r="1.5" fill="#5cffb0" opacity="0.6" />
    </svg>
  );
}
