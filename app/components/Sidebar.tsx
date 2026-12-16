"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { timeAgo } from "./hooks";
import { useVisitorId } from "./visitor";

export function Preferences() {
  const visitorId = useVisitorId();
  const prefs = useQuery(
    api.preferences.get,
    visitorId ? { visitorId } : "skip",
  );
  const save = useMutation(api.preferences.update);
  const update = (p: Omit<Parameters<typeof save>[0], "visitorId">) =>
    visitorId ? save({ ...p, visitorId }) : undefined;
  if (!prefs)
    return (
      <Panel title="Your preferences">
        <Skeleton />
      </Panel>
    );
  return (
    <Panel
      title="Your preferences"
      hint="Yours alone, saved in this browser. Changes re-rank everything live."
    >
      <div className="grid gap-3">
        <Toggle
          label="Prefer online"
          checked={prefs.preferOnline}
          onChange={(v) => update({ preferOnline: v })}
        />
        <Toggle
          label="Avoid sponsor-platform lock-in"
          checked={prefs.avoidPlatformLockIn}
          onChange={(v) => update({ avoidPlatformLockIn: v })}
        />
        <Toggle
          label="Free-to-use stack"
          checked={prefs.requireFreeStack}
          onChange={(v) => update({ requireFreeStack: v })}
        />
        <Slider
          key={`days-${prefs.minBuildDays}`}
          label="Minimum days to build"
          value={prefs.minBuildDays}
          min={1}
          max={21}
          format={(v) => `${v} days`}
          onCommit={(v) => update({ minBuildDays: v })}
        />
        <Slider
          key={`prize-${prefs.prizeWeight}`}
          label="Prize weight"
          value={prefs.prizeWeight}
          min={0}
          max={2}
          step={0.25}
          format={(v) => `${v}×`}
          onCommit={(v) => update({ prizeWeight: v })}
        />
      </div>
      <p className="text-xs text-zinc-500">
        Eligibility is checked for {prefs.country}.
      </p>
    </Panel>
  );
}

export function Learned({ refreshKey }: { refreshKey: number }) {
  const learned = useAction(api.memory.learned);
  const visitorId = useVisitorId();
  const [state, setState] = useState<{
    ready: boolean;
    lines: string[];
  } | null>(null);
  useEffect(() => {
    if (!visitorId) return;
    let live = true;
    learned({ visitorId })
      .then((r) => live && setState(r))
      .catch(() => live && setState({ ready: false, lines: [] }));
    return () => {
      live = false;
    };
  }, [learned, refreshKey, visitorId]);
  return (
    <Panel
      title="What Radar has learned"
      hint="From your likes, entries and dismissals, via Supermemory."
    >
      {!state ? (
        <Skeleton />
      ) : !state.ready ? (
        <p className="text-xs text-zinc-500">
          Supermemory isn&apos;t connected yet.
        </p>
      ) : state.lines.length === 0 ? (
        <p className="text-xs text-zinc-500">
          Like or dismiss a few hackathons and your taste shows up here.
        </p>
      ) : (
        <ul className="grid gap-2 text-sm text-zinc-300">
          {state.lines.map((l) => (
            <li key={l} className="flex gap-2">
              <span className="text-signal">›</span>
              <span>{l}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ScrapeLog({ now }: { now: number }) {
  const status = useQuery(api.scrapeState.status);
  if (!status)
    return (
      <Panel title="Scraper">
        <Skeleton />
      </Panel>
    );
  return (
    <Panel
      title="Scraper"
      hint={`Sources: ${status.sources.map((s) => s.label).join(", ")}`}
    >
      <div>
        <div className="mb-1 flex justify-between text-xs text-zinc-400">
          <span>Firecrawl credits this month</span>
          <span className="font-mono">
            {status.creditsUsed} / {status.creditBudget}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className="h-full rounded-full bg-signal shadow-[0_0_8px_#5cffb0]"
            style={{
              width: `${Math.min(100, (100 * status.creditsUsed) / status.creditBudget)}%`,
            }}
          />
        </div>
      </div>
      {!status.firecrawlReady && (
        <p className="text-xs text-amber">
          FIRECRAWL_API_KEY is not set on the Convex deployment.
        </p>
      )}
      <ul className="grid gap-1.5 text-xs">
        {status.runs.length === 0 && (
          <li className="text-zinc-500">No scans yet.</li>
        )}
        {status.runs.map((r) => (
          <li key={r._id} className="flex items-center gap-2">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                r.status === "ok"
                  ? "bg-signal"
                  : r.status === "running"
                    ? "ping-soft bg-sky"
                    : r.status === "error"
                      ? "bg-coral"
                      : "bg-zinc-500"
              }`}
            />
            <span className="text-zinc-300">
              {r.kind === "listing" ? r.source : `read ${r.note ?? r.source}`}
            </span>
            <span className="truncate text-zinc-500">
              {r.kind === "listing" && r.status === "ok"
                ? `${r.found} found, ${r.inserted} new`
                : r.status !== "ok"
                  ? (r.note ?? r.status)
                  : ""}
            </span>
            <span className="ml-auto shrink-0 text-zinc-600">
              {timeAgo(r.startedAt, now)}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Panel({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-md border border-line bg-panel/80 p-5">
      <h2 className="hud flex items-center gap-2 text-zinc-200">
        <span className="h-1 w-3 bg-signal" />
        {title}
      </h2>
      {hint && (
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">{hint}</p>
      )}
      <div className="mt-4 grid gap-3">{children}</div>
    </section>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-zinc-300">
      {label}
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-sm border transition ${checked ? "border-signal/70 bg-signal/20" : "border-line bg-black/40"}`}
      >
        <span
          className={`absolute top-[2px] h-3.5 w-3.5 rounded-[2px] transition-all ${checked ? "left-[17px] bg-signal shadow-[0_0_8px_#5cffb0]" : "left-[2px] bg-zinc-600"}`}
        />
      </button>
    </label>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  format,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format: (v: number) => string;
  onCommit: (v: number) => void;
}) {
  const [local, setLocal] = useState(value);
  return (
    <label className="grid gap-1 text-sm text-zinc-300">
      <span className="flex justify-between">
        {label}
        <span className="font-mono text-xs text-signal">{format(local)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={local}
        onChange={(e) => setLocal(Number(e.target.value))}
        onPointerUp={() => onCommit(local)}
        onKeyUp={() => onCommit(local)}
        className="accent-[#5cffb0]"
      />
    </label>
  );
}

function Skeleton() {
  return <div className="h-16 animate-pulse rounded-sm bg-white/[0.04]" />;
}

export function EmailAlerts() {
  const visitorId = useVisitorId();
  const state = useQuery(api.alerts.mine, visitorId ? { visitorId } : "skip");
  const subscribe = useMutation(api.alerts.subscribe);
  const unsubscribe = useMutation(api.alerts.unsubscribe);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!state || !visitorId) return null;
  return (
    <Panel
      title="Email alerts"
      hint="A welcome email now, then a daily email when new great fits show up, ranked your way."
    >
      {state.email ? (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate text-zinc-300">
            Sending to {state.email}
          </span>
          <button
            onClick={() => unsubscribe({ visitorId })}
            className="shrink-0 text-xs text-zinc-500 hover:text-zinc-200"
          >
            Unsubscribe
          </button>
        </div>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await subscribe({ visitorId, email });
              setEmail("");
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                      .replace(/^.*Uncaught Error: /, "")
                      .split("\n")[0]
                  : "Couldn't subscribe",
              );
            }
          }}
        >
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="min-w-0 flex-1 rounded-md border border-line bg-black/40 px-3 py-1.5 text-sm outline-none placeholder:text-zinc-600 focus:border-signal/60"
          />
          <button className="rounded-md bg-signal px-3 py-1.5 font-display text-[11px] font-bold text-ink hover:brightness-110">
            SUBSCRIBE
          </button>
        </form>
      )}
      {error && <p className="text-xs text-coral">{error}</p>}
      {!state.ready && (
        <p className="text-xs text-zinc-500">
          Email sending isn&apos;t switched on yet; you&apos;ll get emails once
          it is.
        </p>
      )}
    </Panel>
  );
}

const SITE_URL = (process.env.NEXT_PUBLIC_CONVEX_URL ?? "").replace(
  /\.convex\.cloud\/?$/,
  ".convex.site",
);

export function CalendarFeed() {
  const visitorId = useVisitorId();
  const token = useQuery(
    api.calendar.myFeed,
    visitorId ? { visitorId } : "skip",
  );
  const create = useMutation(api.calendar.createFeed);
  const [copied, setCopied] = useState(false);
  if (token === undefined || !visitorId || !SITE_URL) return null;
  const https = token ? `${SITE_URL}/calendar.ics?token=${token}` : "";
  const webcal = https.replace(/^https:/, "webcal:");
  return (
    <Panel
      title="Deadline calendar"
      hint="Liked and entered hackathons in your calendar, with a reminder a day before. Updates on its own."
    >
      {token ? (
        <div className="flex flex-wrap gap-2 text-xs">
          <a
            href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
            target="_blank"
            rel="noreferrer"
            className="rounded-md border border-line px-3 py-1.5 text-zinc-200 hover:border-signal/50"
          >
            Google Calendar
          </a>
          <a
            href={webcal}
            className="rounded-md border border-line px-3 py-1.5 text-zinc-200 hover:border-signal/50"
          >
            Apple / Outlook
          </a>
          <button
            onClick={async () => {
              await navigator.clipboard.writeText(https);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
            className="rounded-md border border-line px-3 py-1.5 text-zinc-400 hover:border-signal/50 hover:text-zinc-200"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      ) : (
        <button
          onClick={() => create({ visitorId })}
          className="self-start rounded-md border border-signal/50 px-3 py-1.5 text-xs font-medium text-signal hover:bg-signal/10"
        >
          Make my calendar link
        </button>
      )}
    </Panel>
  );
}
