"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { ANYWHERE } from "@/convex/lib/countries";
import { scanNotice } from "@/convex/lib/scan";
import { signed } from "@/convex/lib/taste";
import { SORTS, sortRows, type SortId } from "@/lib/cards";
import { scanFeed } from "@/lib/scanFeed";
import { FlipGrid } from "./components/FlipGrid";
import { HackathonCard } from "./components/HackathonCard";
import {
  CalendarFeed,
  ControlsDrawer,
  EmailAlerts,
  Learned,
  Preferences,
  ScrapeLog,
} from "./components/Sidebar";
import { useCountry } from "./components/country";
import {
  Filters,
  NO_FILTERS,
  ResultsBar,
  activeFilterCount,
  applyFilters,
  type FilterState,
} from "./components/Filters";
import { Intro, useIntro } from "./components/Intro";
import { Picker, usePicker } from "./components/Picker";
import { RadarScope, ScopeLegend } from "./components/RadarScope";
import { ScanTicker } from "./components/ScanTicker";
import { useScoreDeltas } from "./components/scoreDeltas";
import { TasteStrip, moved, useTaste } from "./components/Taste";
import { BellIcon, SlidersIcon } from "./components/icons";
import { useGreatFitNotifications } from "./components/notify";
import { timeAgo, useNow } from "./components/hooks";
import { ToastProvider, useToast } from "./components/Toasts";
import { VisitorProvider, useVisitorId } from "./components/visitor";

const VIEWS = [
  { id: "matches", label: "Matches", noun: "matches" },
  { id: "liked", label: "Liked", noun: "liked" },
  { id: "entered", label: "Entered", noun: "entered" },
  { id: "dismissed", label: "Dismissed", noun: "dismissed" },
] as const;
type View = (typeof VIEWS)[number]["id"];

/** Cards shown before "Show more". Keeps the page a sane length on a phone. */
const PAGE = 10;

export default function Home() {
  return (
    <VisitorProvider>
      <ToastProvider>
        <Radar />
      </ToastProvider>
    </VisitorProvider>
  );
}

function Radar() {
  const visitorId = useVisitorId();
  const toast = useToast();
  const [view, setViewState] = useState<View>("matches");
  // Matches always load: they drive the radar and the headline stats.
  // Ranking depends on the visitor's country, so the lists wait for it.
  const { country, settled } = useCountry();
  const matches = useQuery(
    api.hackathons.list,
    visitorId && settled ? { view: "matches", visitorId } : "skip",
  );
  const other = useQuery(
    api.hackathons.list,
    visitorId && settled && view !== "matches" ? { view, visitorId } : "skip",
  );
  const hackathons = view === "matches" ? matches : other;
  const viewer = useQuery(
    api.hackathons.viewerState,
    visitorId ? { visitorId } : "skip",
  );
  const markAllSeen = useMutation(api.hackathons.markAllSeen);
  const scanNow = useAction(api.scrape.scanNow);
  const now = useNow(1000);
  // Set while this visitor's own "Scan now" press is in flight.
  const [pressedAt, setPressedAt] = useState<number | null>(null);
  const [filters, setFilterState] = useState<FilterState>(NO_FILTERS);
  const [sort, setSortState] = useState<SortId>("fit");
  const [limit, setLimit] = useState(PAGE);
  const [controlsOpen, setControlsOpen] = useState(false);
  const closeControls = useCallback(() => setControlsOpen(false), []);
  const status = useQuery(api.scrapeState.status);

  // Changing what the list shows starts again from the first page of cards.
  const setView = (v: View) => {
    setViewState(v);
    setLimit(PAGE);
  };
  const setFilters = (f: FilterState) => {
    setFilterState(f);
    setLimit(PAGE);
  };
  const setSort = (s: SortId) => {
    setSortState(s);
    setLimit(PAGE);
  };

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
    return sortRows(applyFilters(hackathons, filters, hourNow), sort);
  }, [hackathons, filters, sort, hourNow]);
  const visible = useMemo(() => sorted?.slice(0, limit), [sorted, limit]);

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
  // A scan is in progress when this visitor pressed the button, or when the
  // run log shows one reporting in (a scheduled scan, or another visitor's).
  const feed = useMemo(
    () => (status && now ? scanFeed(status.runs, now) : undefined),
    [status, now],
  );
  const pressed = pressedAt !== null;
  const scanning = pressed || Boolean(feed?.active);
  const notify = useGreatFitNotifications(matches, newIds);

  const closest = useMemo(() => {
    if (!matches || now === 0) return undefined;
    const upcoming = matches
      .filter((h) => h.deadlineAt && h.deadlineAt > now && h.score >= 80)
      .sort((a, b) => a.deadlineAt! - b.deadlineAt!);
    return upcoming[0];
  }, [matches, now]);

  // Jump to a card from the scope, a stat or a toast. The card may be on a
  // later page, filtered out or on another tab, so first make sure it is
  // rendered, then scroll to it once it exists.
  const target = useRef<string | null>(null);
  const flash = (id: string) => {
    const el = document.getElementById(`card-${id}`);
    if (!el) return false;
    el.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "center",
    });
    el.classList.remove("locate");
    void el.offsetWidth;
    el.classList.add("locate");
    return true;
  };
  const locate = (id: string) => {
    if (view === "matches" && flash(id)) return;
    const at =
      view === "matches" && sorted ? sorted.findIndex((h) => h._id === id) : -1;
    if (at === -1) {
      setViewState("matches");
      setFilterState(NO_FILTERS);
      setSortState("fit");
    }
    setLimit(at === -1 ? Number.MAX_SAFE_INTEGER : at + 1);
    target.current = id;
  };
  useEffect(() => {
    if (target.current && flash(target.current)) target.current = null;
  });

  // A toast for each match that arrives while the page is open.
  const known = useRef<Set<string> | null>(null);
  const locateRef = useRef(locate);
  useEffect(() => {
    locateRef.current = locate;
  });
  useEffect(() => {
    if (!matches) return;
    if (known.current === null) {
      known.current = new Set(matches.map((h) => h._id));
      return;
    }
    const fresh = matches.filter((h) => !known.current!.has(h._id));
    fresh.forEach((h) => known.current!.add(h._id));
    fresh.slice(0, 3).forEach((h) =>
      toast({
        key: `new-${h._id}`,
        label: "New signal · tap to view",
        text: h.name,
        onOpen: () => locateRef.current(h._id),
        ms: 8000,
      }),
    );
  }, [matches, toast]);

  // Learned taste: while a reaction is on its way through Supermemory the
  // page says so; when the new scores land, the cards that moved say by how
  // much, and a toast points at the biggest mover.
  const taste = useTaste(now);
  // A first-time visitor is asked to pick three they would enter. While that
  // prompt is up, "How it works" waits its turn in the same spot.
  const picker = usePicker({ matches, taste, now });
  const intro = useIntro(picker.holding);
  const names = useMemo(
    () =>
      new Map(
        [...(matches ?? []), ...(other ?? [])].map((h) => [h._id, h.name]),
      ),
    [matches, other],
  );
  const tastePhaseNow = taste.phase;
  const tasteDeltas = useMemo(
    () =>
      new Map(
        tastePhaseNow?.phase === "updated"
          ? tastePhaseNow.changes.map((c) => [c.hackathonId, c.delta])
          : [],
      ),
    [tastePhaseNow],
  );
  // A preference change says on each card how far it moved that score.
  const prefs = useQuery(
    api.preferences.get,
    visitorId ? { visitorId } : "skip",
  );
  const scoreDeltas = useScoreDeltas(matches, other, prefs, taste);
  const seenRefresh = useRef<number | null | undefined>(undefined);
  const tasteStatus = taste.status;
  useEffect(() => {
    if (!tasteStatus) return;
    const first = seenRefresh.current === undefined;
    if (seenRefresh.current === tasteStatus.refreshedAt) return;
    seenRefresh.current = tasteStatus.refreshedAt;
    // An update from before this visit is not news.
    if (first) return;
    const top = tasteStatus.changes.find((c) => names.has(c.hackathonId));
    if (!top) return;
    toast({
      key: "taste",
      tone: "taste",
      label: "Taste updated · tap to view",
      text: `${moved(tasteStatus.changes.length)}. ${names.get(top.hackathonId)}: ${signed(top.delta)}.`,
      onOpen: () => locateRef.current(top.hackathonId),
      ms: 8000,
    });
  }, [tasteStatus, names, toast]);

  const runScan = async () => {
    setPressedAt(Date.now());
    try {
      const r = await scanNow({});
      if (r.started) {
        toast({
          key: "scan",
          label: "Scan complete",
          text: "Anything new is marked on the radar and in your matches.",
        });
      } else {
        // Not an error: the data is fresh, or a scan is already under way.
        const { state, lastScanAt, retryAt } = r;
        const notice =
          state && state !== "started" && lastScanAt && retryAt
            ? scanNotice({ state, lastScanAt, retryAt }, Date.now())
            : { label: "Already fresh", text: r.reason ?? "" };
        toast({
          key: "scan",
          tone: state === "running" ? "sky" : "signal",
          ...notice,
        });
      }
    } catch (e) {
      toast({
        key: "scan",
        tone: "coral",
        label: "Scan failed",
        text: e instanceof Error ? e.message : "Try again in a moment.",
      });
    } finally {
      setPressedAt(null);
    }
  };

  const filtersActive = activeFilterCount(filters);
  const viewMeta = VIEWS.find((v) => v.id === view)!;
  const more = sorted && visible ? sorted.length - visible.length : 0;

  return (
    <div className="mx-auto max-w-[1360px] px-4 pb-28 sm:px-8 lg:pb-10">
      <a
        href="#matches"
        className="btn btn-signal sr-only z-[70] focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to matches
      </a>
      <header className="flex items-center gap-3 border-b border-line py-4">
        <span className="max-[359px]:hidden">
          <RadarLogo />
        </span>
        <div className="mr-auto leading-none">
          <span className="font-display text-[15px] font-bold tracking-tight whitespace-nowrap sm:text-base">
            HACKATHON<span className="text-signal"> RADAR</span>
          </span>
          <span className="hud mt-1 hidden text-mute sm:block">
            Signal over noise · {SOURCE_COUNT} sources
          </span>
        </div>
        <button
          type="button"
          onClick={intro.show}
          className="btn btn-quiet hud hidden sm:inline-flex"
        >
          How it works
        </button>
        {notify.supported && (
          <button
            type="button"
            onClick={() => void notify.toggle()}
            aria-pressed={notify.enabled}
            data-tip="Browser notification when a new great fit appears while this tab is open"
            data-tip-side="end"
            data-tip-below
            data-tip-wrap
            className={`btn hud ${notify.enabled ? "btn-on" : ""}`}
          >
            <BellIcon
              className="hidden h-3.5 w-3.5 sm:block"
              filled={notify.enabled}
            />
            {notify.enabled ? "Alerts on" : "Alert me"}
          </button>
        )}
      </header>

      <section className="grid gap-x-12 gap-y-7 py-8 [grid-template-areas:'text''scope''stats'] md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:py-12 md:[grid-template-areas:'text_scope''stats_scope']">
        <div className="self-end [grid-area:text]">
          <p
            className="hud flex items-center gap-2 text-signal"
            aria-live="polite"
          >
            <span className="relative flex h-2 w-2">
              <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-signal" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-signal" />
            </span>
            {scanning
              ? "Scanning sources…"
              : `Live${lastScan && now ? ` · last scan ${timeAgo(lastScan, now)}` : ""}`}
          </p>
          <h1 className="mt-4 font-display text-[34px] leading-[1.05] font-bold tracking-tight text-balance sm:text-5xl md:text-[40px] lg:text-5xl xl:text-[58px]">
            {stats ? (
              stats.open === 0 ? (
                "Scanning for hackathons that fit you."
              ) : (
                <>
                  <span key={stats.great} className="count-flash text-signal">
                    {stats.great}
                  </span>{" "}
                  great {stats.great === 1 ? "fit" : "fits"} on your radar.
                </>
              )
            ) : (
              "Hackathons that fit you, found live."
            )}
          </h1>
          <p className="mt-4 max-w-xl text-base text-zinc-300 sm:text-lg">
            {stats && stats.open > 0
              ? `Out of ${stats.open} open ${stats.open === 1 ? "hackathon" : "hackathons"}`
              : "Every open hackathon"}{" "}
            from Devpost, MLH, Luma, Devfolio, DoraHacks and lablab.ai, ranked
            for you with every point explained. It learns your taste as you go.
            No login.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={pressed}
              aria-busy={scanning}
              onClick={runScan}
              className="btn btn-signal btn-lg min-w-[10.25rem] text-sm shadow-[0_0_30px_-6px_rgba(92,255,176,0.7)] hover:shadow-[0_0_40px_-4px_rgba(92,255,176,0.9)] disabled:opacity-80 md:max-lg:min-w-[9.75rem] md:max-lg:px-4"
            >
              <span
                className={`h-2 w-2 rounded-full bg-ink ${scanning ? "ping-soft" : ""}`}
              />
              {scanning ? "SCANNING…" : "SCAN NOW"}
            </button>
            <a
              href="#matches"
              className="btn btn-lg font-display text-sm font-bold md:max-lg:px-4"
            >
              SEE MATCHES
            </a>
          </div>
          <ScanTicker feed={feed} now={now} pressedAt={pressedAt} />
        </div>

        <div className="min-w-0 self-center [grid-area:scope]">
          <div className="mx-auto w-full max-w-[300px] sm:max-w-[380px] md:max-w-[460px]">
            <RadarScope
              blips={matches}
              newIds={newIds}
              now={now}
              scanning={scanning}
              onSelect={locate}
            />
          </div>
          <ScopeLegend />
        </div>

        <dl className="grid grid-cols-2 gap-px self-start overflow-hidden rounded-md border border-line bg-line [grid-area:stats] sm:grid-cols-4 md:grid-cols-2 xl:grid-cols-4">
          <Stat label="Open" value={stats ? String(stats.open) : null} />
          <Stat
            label="New for you"
            value={stats ? String(newIds.size) : null}
            accent={newIds.size > 0}
          />
          <Stat
            label="Top prize"
            value={
              stats
                ? stats.topPrize
                  ? `$${Math.round(stats.topPrize / 1000)}k`
                  : "—"
                : null
            }
          />
          <Stat
            label="Next deadline"
            value={
              stats
                ? closest?.deadlineAt
                  ? `${Math.ceil((closest.deadlineAt - now) / 86_400_000)}d`
                  : "—"
                : null
            }
            warn
            hint={closest ? `Show ${closest.name}` : undefined}
            onClick={closest ? () => locate(closest._id) : undefined}
          />
        </dl>
      </section>

      <Intro open={intro.open} onClose={intro.close} />
      <Picker
        picker={picker}
        taste={taste}
        now={now}
        names={names}
        onLocate={locate}
      />

      <div
        id="matches"
        className="grid scroll-mt-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_340px]"
      >
        <main className="min-h-dvh min-w-0">
          <nav
            aria-label="Lists"
            className="no-scrollbar sticky top-0 z-30 -mx-4 mb-4 flex items-center gap-1 overflow-x-auto border-b border-line bg-ink/90 px-4 backdrop-blur-md sm:-mx-8 sm:px-8 lg:mx-0 lg:px-0"
          >
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setView(v.id)}
                aria-current={view === v.id ? "page" : undefined}
                className={`hud -mb-px shrink-0 border-b-2 px-3 py-3.5 transition-colors focus-visible:outline-offset-[-2px] ${
                  view === v.id
                    ? "border-signal text-zinc-50"
                    : "border-transparent text-mute hover:text-zinc-50"
                }`}
              >
                {v.label}
                {v.id === "matches" && stats ? (
                  <span className="ml-1.5 text-signal">{stats.open}</span>
                ) : v.id === view && other ? (
                  <span className="ml-1.5 text-signal">{other.length}</span>
                ) : null}
              </button>
            ))}
          </nav>

          <Filters value={filters} onChange={setFilters} country={country} />
          <ResultsBar
            loading={sorted === undefined}
            shown={visible?.length ?? 0}
            total={sorted?.length ?? 0}
            noun={
              view === "matches"
                ? sorted?.length === 1
                  ? "match"
                  : "matches"
                : viewMeta.noun
            }
            filtersActive={filtersActive}
            onClear={() => setFilters(NO_FILTERS)}
            sort={sort}
            onSort={setSort}
          />

          {newIds.size > 0 && view === "matches" && sorted?.length !== 0 && (
            <div className="mb-4 flex items-center gap-2 rounded-md border border-signal/35 bg-signal/[0.07] py-1.5 pr-1.5 pl-4 text-sm max-sm:[&>button]:px-2 sm:gap-3">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-signal" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-signal" />
              </span>
              <span className="text-zinc-100">
                <strong className="whitespace-nowrap text-signal">
                  {newIds.size} new {newIds.size === 1 ? "signal" : "signals"}
                </strong>
                <span className="hidden sm:inline"> since you last looked</span>
              </span>
              {sort !== "newest" && (
                <button
                  type="button"
                  onClick={() => setSort("newest")}
                  className="btn btn-quiet btn-sm hud ml-auto shrink-0 text-signal hover:text-signal"
                >
                  Show first
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  if (visitorId) await markAllSeen({ visitorId });
                  baseline.current = Date.now();
                  setBaselineAt(Date.now());
                }}
                className={`btn btn-quiet btn-sm hud shrink-0 text-signal hover:text-signal ${sort === "newest" ? "ml-auto" : ""}`}
              >
                Mark seen
              </button>
            </div>
          )}

          <TasteStrip
            phase={taste.phase}
            now={now}
            names={names}
            onLocate={locate}
          />

          {visible === undefined || sorted === undefined ? (
            <div aria-busy aria-label="Loading hackathons" className={GRID}>
              {Array.from({ length: 4 }).map((_, i) => (
                <CardSkeleton key={i} />
              ))}
            </div>
          ) : sorted.length === 0 ? (
            hackathons && hackathons.length > 0 ? (
              <EmptyPanel
                title="Nothing matches these filters"
                text="Try a broader search, or switch a filter off."
              >
                <button
                  type="button"
                  onClick={() => setFilters(NO_FILTERS)}
                  className="btn btn-on btn-sm hud"
                >
                  Clear filters
                </button>
              </EmptyPanel>
            ) : (
              <EmptyState
                view={view}
                scanning={pressed}
                onScan={runScan}
                onMatches={() => setView("matches")}
              />
            )
          ) : (
            <>
              {/* Cards glide to their new rank when the order changes. A
                  different tab is a different list, so it starts afresh. */}
              <FlipGrid
                key={view}
                order={visible.map((h) => h._id).join(" ")}
                className={GRID}
              >
                {visible.map((h, i) => (
                  <div
                    key={h._id}
                    id={`card-${h._id}`}
                    data-flip={h._id}
                    className="scroll-mt-16 rounded-md cols2:has-[[data-why]]:z-20"
                  >
                    <HackathonCard
                      h={h}
                      isNew={newIds.has(h._id)}
                      now={now}
                      index={i}
                      learning={
                        taste.phase?.phase === "learning" &&
                        taste.phase.pending.hackathonId === h._id
                          ? taste.phase.pending.kind
                          : undefined
                      }
                      tasteDelta={tasteDeltas.get(h._id)}
                      scoreDelta={scoreDeltas.get(h._id)}
                      country={country ?? ANYWHERE}
                    />
                  </div>
                ))}
              </FlipGrid>
              {more > 0 && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                  <button
                    type="button"
                    onClick={() => setLimit((n) => n + PAGE)}
                    className="btn btn-lg hud"
                  >
                    Show {Math.min(PAGE, more)} more
                  </button>
                  {more > PAGE && (
                    <button
                      type="button"
                      onClick={() => setLimit(Number.MAX_SAFE_INTEGER)}
                      className="btn btn-quiet btn-lg hud"
                    >
                      Show all {sorted.length}
                    </button>
                  )}
                  <span className="hud w-full text-center text-faint">
                    {more} lower-ranked{" "}
                    {sort === "fit" ? "by fit" : `by ${sortLabel(sort)}`} not
                    shown
                  </span>
                </div>
              )}
            </>
          )}
        </main>

        <ControlsDrawer open={controlsOpen} onClose={closeControls}>
          <Preferences />
          <Learned now={now} />
          <EmailAlerts />
          <CalendarFeed />
          <ScrapeLog now={now} />
        </ControlsDrawer>
      </div>

      {/* Phones and tablets: the control panels live in a drawer. */}
      <button
        type="button"
        onClick={() => setControlsOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={controlsOpen}
        aria-controls="controls"
        className="btn btn-lg hud fixed bottom-4 left-1/2 z-30 -translate-x-1/2 border-signal/50 bg-ink/90 text-signal shadow-[0_8px_30px_rgba(0,0,0,0.7),0_0_24px_-6px_rgba(92,255,176,0.6)] backdrop-blur-md active:translate-y-0 lg:hidden"
      >
        <SlidersIcon />
        Tune radar
        <span className="text-mute">· alerts</span>
      </button>

      <footer className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <span className="hud text-faint">
          Built for Build Break · Convex · Firecrawl · Supermemory · Sentry
        </span>
        <a
          href="https://github.com/Robertg761/hackathon-radar"
          className="hud rounded-sm text-mute transition-colors hover:text-signal"
          target="_blank"
          rel="noreferrer"
        >
          Source on GitHub ↗
        </a>
      </footer>
    </div>
  );
}

/** Two columns where a card would still be ~350px wide; one otherwise. */
const GRID = "grid gap-4 cols2:grid-cols-2";

const sortLabel = (id: SortId) =>
  SORTS.find((s) => s.id === id)!.label.toLowerCase();

const SOURCE_COUNT = 6;

function Stat({
  label,
  value,
  accent,
  warn,
  hint,
  onClick,
}: {
  label: string;
  /** null while loading. */
  value: string | null;
  accent?: boolean;
  warn?: boolean;
  hint?: string;
  onClick?: () => void;
}) {
  const body = (
    <>
      <dt className="hud text-mute">{label}</dt>
      <dd
        key={value}
        className={`mt-1 font-mono text-2xl font-semibold ${
          value === null
            ? ""
            : `count-flash ${accent ? "text-signal" : warn ? "text-amber" : "text-zinc-50"}`
        }`}
      >
        {value ?? <span className="skeleton block h-8 w-12" />}
      </dd>
    </>
  );
  // A stat that leads somewhere is a button; the rest are plain figures.
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      title={hint}
      className="bg-ink/90 px-4 py-3 text-left transition-colors hover:bg-raised focus-visible:outline-offset-[-2px]"
    >
      {body}
    </button>
  ) : (
    <div className="bg-ink/90 px-4 py-3">{body}</div>
  );
}

function CardSkeleton() {
  return (
    <div
      aria-hidden
      className="rounded-md border border-line bg-panel/70 p-4 pl-5 sm:p-5 sm:pl-6"
    >
      <div className="flex items-start gap-3">
        <div className="grid flex-1 gap-2.5">
          <div className="skeleton h-3 w-28" />
          <div className="skeleton h-5 w-4/5" />
        </div>
        <div className="skeleton h-[52px] w-[52px] !rounded-full" />
      </div>
      <div className="skeleton mt-4 h-3.5 w-11/12" />
      <div className="skeleton mt-2 h-3.5 w-2/3" />
      <div className="mt-5 grid grid-cols-3 gap-4 border-y border-line py-3">
        <div className="skeleton h-9" />
        <div className="skeleton h-9" />
        <div className="skeleton h-9" />
      </div>
      <div className="mt-3 flex gap-1.5">
        <div className="skeleton h-5 w-14" />
        <div className="skeleton h-5 w-24" />
        <div className="skeleton h-5 w-20" />
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <div className="skeleton h-10 w-10" />
        <div className="skeleton h-10 w-10" />
        <div className="skeleton h-10 w-10" />
        <div className="skeleton h-10 w-20" />
      </div>
    </div>
  );
}

function EmptyPanel({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="grid place-items-center rounded-md border border-dashed border-edge px-6 py-14 text-center">
      <RadarLogo size={52} />
      <p className="mt-4 font-medium text-zinc-100">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-mute">{text}</p>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

function EmptyState({
  view,
  scanning,
  onScan,
  onMatches,
}: {
  view: View;
  scanning: boolean;
  onScan: () => void;
  onMatches: () => void;
}) {
  if (view === "matches")
    return (
      <EmptyPanel
        title="No matches on the radar yet"
        text="The radar scans on a schedule. Run a scan now, or leave this open and new signals will appear on their own."
      >
        <button
          type="button"
          disabled={scanning}
          onClick={onScan}
          className="btn btn-signal btn-sm text-[11px] tracking-wide"
        >
          {scanning ? "SCANNING…" : "SCAN NOW"}
        </button>
      </EmptyPanel>
    );
  const copy = {
    liked: {
      title: "Nothing liked yet",
      text: "Tap the heart on a match to keep it here. Liked hackathons also shape what Radar ranks first.",
    },
    entered: {
      title: "Nothing entered yet",
      text: "Tap the tick on a hackathon you have entered to track it here and in your deadline calendar.",
    },
    dismissed: {
      title: "Nothing dismissed",
      text: "Hackathons you dismiss land here. You can restore any of them later.",
    },
  }[view];
  return (
    <EmptyPanel {...copy}>
      <button type="button" onClick={onMatches} className="btn btn-sm hud">
        Back to matches
      </button>
    </EmptyPanel>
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
