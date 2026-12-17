"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import { ANYWHERE, COUNTRY_CHOICES, placeLabel } from "@/convex/lib/countries";
import { timeAgo } from "./hooks";
import { CheckIcon, ChevronIcon, HeartIcon, XIcon } from "./icons";
import { NOTED, moved, useTaste } from "./Taste";
import { useToast } from "./Toasts";
import { useVisitorId } from "./visitor";

/**
 * Holds the control panels. On wide screens it is a sticky column beside the
 * cards, so preferences stay in view while the list re-ranks. Below the `lg`
 * breakpoint it is a drawer that slides in from the right, opened from the
 * floating "Tune radar" button, so nobody has to scroll past every card to
 * reach preferences, alerts or the calendar.
 */
export function ControlsDrawer({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia("(min-width: 1024px)");
    if (wide.matches) return onClose();
    const opener = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    const focusTimer = setTimeout(() => closeButton.current?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (e.key !== "Tab" || !panel.current) return;
      // Keep keyboard focus inside the open drawer.
      const items = panel.current.querySelectorAll<HTMLElement>(
        "a[href], button:not([disabled]), input, select, [tabindex='0']",
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const onWide = () => wide.matches && onClose();
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
      opener?.focus?.();
    };
  }, [open, onClose]);

  return (
    <>
      <div
        aria-hidden
        onClick={onClose}
        className={`drawer-backdrop fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <aside
        ref={panel}
        id="controls"
        aria-label="Radar controls"
        className={`drawer fixed inset-y-0 right-0 z-50 flex w-[min(26rem,calc(100vw-2.5rem))] flex-col border-l border-edge bg-ink shadow-[-24px_0_60px_rgba(0,0,0,0.6)] transition-[translate,visibility] duration-300 ease-out lg:visible lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-2rem)] lg:w-auto lg:translate-x-0 lg:self-start lg:border-0 lg:bg-transparent lg:shadow-none ${
          open ? "visible translate-x-0" : "invisible translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-line py-3 pr-3 pl-5 lg:hidden">
          <h2 className="font-display text-sm font-bold tracking-tight">
            TUNE <span className="text-signal">RADAR</span>
          </h2>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            aria-label="Close controls"
            className="btn btn-quiet h-10 w-10 px-0"
          >
            <XIcon />
          </button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-3 overflow-x-hidden overflow-y-auto overscroll-contain p-4 [scrollbar-width:thin] lg:p-0">
          {children}
        </div>
      </aside>
    </>
  );
}

export function Preferences() {
  const visitorId = useVisitorId();
  const prefs = useQuery(
    api.preferences.get,
    visitorId ? { visitorId } : "skip",
  );
  const save = useMutation(api.preferences.update);
  const toast = useToast();
  const [saved, setSaved] = useState(0);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(0), 2200);
    return () => clearTimeout(t);
  }, [saved]);
  const update = async (p: Omit<Parameters<typeof save>[0], "visitorId">) => {
    if (!visitorId) return;
    try {
      await save({ ...p, visitorId });
      setSaved((n) => n + 1);
    } catch {
      toast({
        key: "prefs",
        tone: "coral",
        label: "Couldn't save that",
        text: "Your preference didn't change. Try again.",
      });
    }
  };
  if (!prefs)
    return (
      <Panel title="Your preferences">
        <Skeleton lines={5} />
      </Panel>
    );
  return (
    <Panel
      title="Your preferences"
      hint="Yours alone. Changes re-rank the list live."
      status={saved ? "Saved" : undefined}
    >
      <label className="grid gap-1.5 text-sm text-zinc-200">
        Your country
        <span className="relative">
          <select
            value={prefs.country}
            onChange={(e) => update({ country: e.target.value })}
            className="field appearance-none pr-9"
          >
            {COUNTRY_CHOICES.map((c) => (
              <option key={c} value={c}>
                {c === ANYWHERE ? "Anywhere (or not listed)" : c}
              </option>
            ))}
          </select>
          <ChevronIcon className="pointer-events-none absolute top-1/2 right-3 h-3 w-3 -translate-y-1/2 text-mute" />
        </span>
        <span className="text-xs leading-relaxed text-mute">
          {prefs.country === ANYWHERE
            ? "Only hackathons open worldwide count as confirmed for you."
            : `Each hackathon's rules are checked for ${placeLabel(prefs.country)}.`}
        </span>
      </label>
      <div className="-my-1 grid">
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
      </div>
      <Slider
        key={`days-${prefs.minBuildDays}`}
        label="Minimum days to build"
        value={prefs.minBuildDays}
        min={1}
        max={21}
        format={(v) => `${v} ${v === 1 ? "day" : "days"}`}
        onCommit={(v) => update({ minBuildDays: v })}
      />
      <Slider
        key={`prize-${prefs.prizeWeight}`}
        label="Prize weight"
        value={prefs.prizeWeight}
        min={0}
        max={2}
        step={0.25}
        format={(v) => (v === 0 ? "Ignore prizes" : `${v}×`)}
        onCommit={(v) => update({ prizeWeight: v })}
      />
    </Panel>
  );
}

/** Supermemory's summary is re-read when the cached copy is older than this. */
const PROFILE_MAX_AGE_MS = 5 * 60 * 1000;

const REACTION_ICON = {
  liked: <HeartIcon filled className="h-3 w-3 text-signal" />,
  entered: <CheckIcon className="h-3 w-3 text-sky" />,
  dismissed: <XIcon className="h-3 w-3 text-coral" />,
};

/**
 * "What Radar has learned": the reaction it is learning from right now, the
 * reactions it has stored, and Supermemory's own summary of the visitor. It
 * reads the reactive `taste.status` query, so it updates by itself when a
 * reaction lands; nothing here polls.
 */
export function Learned({ now }: { now: number }) {
  const visitorId = useVisitorId();
  const { status, phase, unavailable } = useTaste(now);
  const readProfile = useAction(api.memory.learned);
  // Shown only when the live status is unavailable (an older backend).
  const [plain, setPlain] = useState<string[] | null>(null);
  useEffect(() => {
    if (!unavailable || !visitorId) return;
    readProfile({ visitorId })
      .then((r) => setPlain(r.lines))
      .catch(() => setPlain([]));
  }, [unavailable, visitorId, readProfile]);
  // The summary is cached with the status. Ask Supermemory for it once per
  // visit, and only when that copy is missing or old.
  const asked = useRef(false);
  const [answered, setAnswered] = useState(false);
  const ready = status?.ready;
  const learnedAt = status?.learnedAt;
  useEffect(() => {
    if (!visitorId || !ready || learnedAt === undefined || asked.current)
      return;
    asked.current = true;
    if (learnedAt !== null && Date.now() - learnedAt < PROFILE_MAX_AGE_MS)
      return;
    readProfile({ visitorId })
      .catch(() => {})
      .finally(() => setAnswered(true));
  }, [visitorId, ready, learnedAt, readProfile]);

  if (!status)
    return (
      <Panel title="What Radar has learned">
        {plain ? <LearnedLines lines={plain} /> : <Skeleton lines={3} />}
      </Panel>
    );
  const { liked, entered, dismissed } = status.reactions;
  const total = liked + entered + dismissed;
  const counts = [
    liked && `${liked} liked`,
    entered && `${entered} entered`,
    dismissed && `${dismissed} dismissed`,
  ].filter(Boolean);
  const lines = status.learned;
  return (
    <Panel
      title="What Radar has learned"
      hint="From your reactions, via Supermemory."
      status={phase?.phase === "learning" ? "Learning…" : undefined}
    >
      {!status.ready ? (
        <p className="text-sm text-mute">
          Supermemory isn&apos;t connected yet.
        </p>
      ) : (
        <>
          {phase && phase.phase !== "idle" && (
            <p
              role="status"
              className="flex items-start gap-2 text-[13px] leading-snug text-violet-200"
            >
              <span className="relative mt-[5px] flex h-1.5 w-1.5 shrink-0">
                {phase.phase === "learning" && (
                  <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-violet-300" />
                )}
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-violet-300" />
              </span>
              <span>
                {phase.phase === "learning"
                  ? `${NOTED[phase.pending.kind](phase.pending.name)} ${
                      phase.pending.kind === "clear"
                        ? "Scores will settle shortly."
                        : "Learning from it now."
                    }`
                  : phase.phase === "failed"
                    ? "Your last reaction is saved, but Supermemory couldn't be reached to learn from it."
                    : `Taste updated ${timeAgo(phase.at, now)} · ${
                        phase.changes.length
                          ? moved(phase.changes.length)
                          : "no scores moved"
                      }`}
              </span>
            </p>
          )}
          {total > 0 && (
            <div>
              <p className="hud text-faint">
                Learning from · {counts.join(" · ")}
              </p>
              <ul className="mt-1.5 grid gap-1 text-[13px] leading-snug">
                {status.recent.map((r) => (
                  <li key={r.hackathonId} className="flex items-start gap-2">
                    <span className="mt-[3px] shrink-0">
                      {REACTION_ICON[r.status]}
                    </span>
                    <span className="min-w-0 text-zinc-200">
                      <span className="sr-only">{r.status}: </span>
                      {r.name}
                      {r.reason && (
                        <span className="text-mute"> · {r.reason}</span>
                      )}
                    </span>
                  </li>
                ))}
                {total > status.recent.length && (
                  <li className="pl-5 text-xs text-mute">
                    and {total - status.recent.length} more
                  </li>
                )}
              </ul>
            </div>
          )}
          {lines && lines.length > 0 ? (
            <div>
              <p className="hud mb-1.5 text-faint">
                Supermemory&apos;s read on you
              </p>
              <LearnedLines lines={lines} />
            </div>
          ) : lines === null && !answered ? (
            <Skeleton lines={2} />
          ) : (
            <p className="text-sm text-mute">
              {total === 0
                ? "Nothing yet. Like or dismiss a few hackathons and your taste shows up here."
                : "Supermemory writes a summary of your taste once it has digested these. Your reactions already shape the ranking."}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

function LearnedLines({ lines }: { lines: string[] }) {
  if (lines.length === 0)
    return (
      <p className="text-sm text-mute">
        Nothing yet. Like or dismiss a few hackathons and your taste shows up
        here.
      </p>
    );
  return (
    <ul className="grid gap-1.5 text-[13px] leading-snug text-zinc-200">
      {lines.map((l) => (
        <li key={l} className="flex gap-2">
          <span aria-hidden className="text-violet-300">
            ✦
          </span>
          <span>{l}</span>
        </li>
      ))}
    </ul>
  );
}

const RUN_DOT: Record<string, string> = {
  ok: "bg-signal",
  running: "ping-soft bg-sky",
  error: "bg-coral",
};

export function ScrapeLog({ now }: { now: number }) {
  const status = useQuery(api.scrapeState.status);
  if (!status)
    return (
      <Panel title="Scraper">
        <Skeleton lines={4} />
      </Panel>
    );
  const pct = Math.min(100, (100 * status.creditsUsed) / status.creditBudget);
  return (
    <Panel
      title="Scraper"
      hint={`Reading ${status.sources.map((s) => s.label).join(", ")}.`}
      meta={status.runs[0] && now ? timeAgo(status.runs[0].startedAt, now) : ""}
      defaultOpen={false}
    >
      <div>
        <div className="mb-1.5 flex justify-between text-xs text-zinc-300">
          <span>Firecrawl credits this month</span>
          <span className="font-mono">
            {status.creditsUsed} / {status.creditBudget}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Firecrawl credits used this month"
          aria-valuemin={0}
          aria-valuemax={status.creditBudget}
          aria-valuenow={status.creditsUsed}
          className="h-1.5 overflow-hidden rounded-full bg-line"
        >
          <div
            className={`h-full rounded-full ${pct > 85 ? "bg-amber" : "bg-signal shadow-[0_0_8px_#5cffb0]"}`}
            style={{ width: `${pct}%` }}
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
          <li className="text-mute">No scans yet. Hit Scan now to run one.</li>
        )}
        {status.runs.map((r) => (
          <li key={r._id} className="flex items-center gap-2">
            <span
              aria-hidden
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${RUN_DOT[r.status] ?? "bg-zinc-500"}`}
            />
            <span className="shrink-0 text-zinc-200">
              {r.kind === "listing" ? r.source : "read"}
            </span>
            <span className="min-w-0 flex-1 truncate text-mute">
              {r.kind !== "listing"
                ? (r.note ?? r.source)
                : r.status === "ok"
                  ? `${r.found} found, ${r.inserted} new`
                  : (r.note ?? r.status)}
            </span>
            <span className="shrink-0 font-mono text-[11px] text-faint">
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
  status,
  meta,
  defaultOpen = true,
  children,
}: {
  title: string;
  hint?: string;
  /** Short confirmation shown beside the title, e.g. "Saved". */
  status?: string;
  /** Quiet summary shown beside the title while the panel is closed. */
  meta?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section className="rounded-md border border-line bg-panel/85">
      <h2>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={bodyId}
          className="hud group flex w-full items-center gap-2 rounded-md px-4 py-3 text-left text-zinc-100 sm:px-5"
        >
          <span aria-hidden className="h-1 w-3 shrink-0 bg-signal" />
          <span className="min-w-0 truncate">{title}</span>
          <span
            role="status"
            className="ml-auto shrink-0 tracking-[0.08em] text-signal"
          >
            {status}
          </span>
          {!open && meta && !status && (
            <span className="shrink-0 tracking-[0.08em] text-faint">
              {meta}
            </span>
          )}
          <ChevronIcon
            className={`h-3.5 w-3.5 shrink-0 text-faint transition group-hover:text-zinc-100 ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <div id={bodyId} hidden={!open} className="reveal px-4 pb-4 sm:px-5">
        {hint && (
          <p className="-mt-1 text-xs leading-relaxed text-mute">{hint}</p>
        )}
        <div className="mt-3 grid gap-3">{children}</div>
      </div>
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
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="group -mx-2 flex min-h-11 items-center lg:min-h-9 justify-between gap-3 rounded-md px-2 text-left text-sm text-zinc-200 transition hover:bg-white/[0.03] hover:text-zinc-50"
    >
      {label}
      <span
        aria-hidden
        className={`relative h-[22px] w-10 shrink-0 rounded-[5px] border transition-colors ${checked ? "border-signal/70 bg-signal/20" : "border-edge bg-black/40 group-hover:border-zinc-500"}`}
      >
        <span
          className={`absolute top-[2px] h-4 w-4 rounded-[3px] transition-all ${checked ? "left-[19px] bg-signal shadow-[0_0_8px_#5cffb0]" : "left-[2px] bg-zinc-500"}`}
        />
      </span>
    </button>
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
  const commit = () => {
    if (local !== value) onCommit(local);
  };
  return (
    <label className="grid gap-1 text-sm text-zinc-200">
      <span className="flex items-baseline justify-between gap-3">
        {label}
        <span className="font-mono text-xs text-signal">{format(local)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={local}
        aria-valuetext={format(local)}
        onChange={(e) => setLocal(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="slider"
        style={{
          ["--fill" as string]: `${((local - min) / (max - min)) * 100}%`,
        }}
      />
    </label>
  );
}

function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div aria-hidden className="grid gap-2.5">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="skeleton h-3.5"
          style={{ width: `${[92, 70, 84, 58, 76][i % 5]}%` }}
        />
      ))}
    </div>
  );
}

const EMAIL_HINT =
  "A welcome email now, then one a day when new great fits show up.";

export function EmailAlerts() {
  const visitorId = useVisitorId();
  const state = useQuery(api.alerts.mine, visitorId ? { visitorId } : "skip");
  const subscribe = useMutation(api.alerts.subscribe);
  const unsubscribe = useMutation(api.alerts.unsubscribe);
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!state || !visitorId)
    return (
      <Panel title="Email alerts">
        <Skeleton lines={2} />
      </Panel>
    );
  return (
    <Panel title="Email alerts" hint={EMAIL_HINT}>
      {state.email ? (
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="flex min-w-0 items-center gap-2 text-zinc-200">
            <span
              aria-hidden
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-signal shadow-[0_0_8px_#5cffb0]"
            />
            <span className="truncate">Sending to {state.email}</span>
          </span>
          <button
            type="button"
            onClick={async () => {
              await unsubscribe({ visitorId });
              toast({
                key: "email",
                tone: "neutral",
                label: "Unsubscribed",
                text: "No more alert emails from Radar.",
              });
            }}
            className="btn btn-quiet btn-sm shrink-0 text-xs"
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
            setBusy(true);
            try {
              await subscribe({ visitorId, email });
              setEmail("");
              toast({
                key: "email",
                label: "Email alerts on",
                text: "A welcome email with your current great fits is on its way.",
              });
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                      .replace(/^.*Uncaught Error: /, "")
                      .split("\n")[0]
                  : "Couldn't subscribe",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <input
            type="email"
            required
            autoComplete="email"
            aria-label="Email address"
            aria-invalid={error ? true : undefined}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="field min-w-0 flex-1"
          />
          <button
            disabled={busy}
            className="btn btn-signal shrink-0 text-[11px] tracking-wide"
          >
            {busy ? "SENDING…" : "SUBSCRIBE"}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-xs text-coral">
          {error}
        </p>
      )}
      {!state.ready && (
        <p className="text-xs text-mute">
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
  if (!SITE_URL) return null;
  if (token === undefined || !visitorId)
    return (
      <Panel title="Deadline calendar">
        <Skeleton lines={2} />
      </Panel>
    );
  const https = token ? `${SITE_URL}/calendar.ics?token=${token}` : "";
  const webcal = https.replace(/^https:/, "webcal:");
  return (
    <Panel
      title="Deadline calendar"
      hint="Liked and entered deadlines in your own calendar, with a reminder the day before."
    >
      {token ? (
        <div className="flex flex-wrap gap-2 text-xs [&>*]:flex-1 [&>*]:px-2.5">
          <a
            href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Add to Google Calendar"
            className="btn btn-sm"
          >
            Google
          </a>
          <a
            href={webcal}
            aria-label="Add to Apple Calendar or Outlook"
            className="btn btn-sm"
          >
            Apple / Outlook
          </a>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(https);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } catch {
                window.prompt("Copy your calendar link", https);
              }
            }}
            className={`btn btn-sm ${copied ? "btn-on" : ""}`}
          >
            {copied ? "Copied ✓" : "Copy link"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => create({ visitorId })}
          className="btn btn-on btn-sm w-full text-xs font-medium"
        >
          Make my calendar link
        </button>
      )}
    </Panel>
  );
}
