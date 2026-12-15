"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { HackathonCard } from "./components/HackathonCard";
import { Learned, Preferences, ScrapeLog } from "./components/Sidebar";
import { useNow } from "./components/hooks";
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

  // Freeze "last looked" at the moment the page opened, so items stay marked
  // new for this visit. Anything that arrives live while open is new too.
  const baseline = useRef<number | null>(null);
  const [baselineAt, setBaselineAt] = useState<number | null>(null);
  useEffect(() => {
    if (viewer && visitorId && baseline.current === null) {
      // First visit: nothing is "new" yet; start the clock now.
      const at = viewer.lastSeenAt ?? Date.now();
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

  const sorted = useMemo(() => {
    if (!hackathons) return undefined;
    // New matches float to the top of the Matches view.
    if (view !== "matches") return hackathons;
    return [...hackathons].sort(
      (a, b) => Number(newIds.has(b._id)) - Number(newIds.has(a._id)),
    );
  }, [hackathons, newIds, view]);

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
            live.
          </p>
        </div>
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

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px]">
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
            <EmptyState view={view} />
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
          <ScrapeLog now={now} />
        </aside>
      </div>

      <footer className="mt-12 text-center text-xs text-zinc-600">
        Built with Convex, Firecrawl and Supermemory for Build Break.
      </footer>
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
