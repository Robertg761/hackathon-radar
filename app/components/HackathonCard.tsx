"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { fitLevel, fitSummary } from "@/convex/lib/fit";
import { buildIcs } from "@/convex/lib/ics";
import { countdown, shortDate } from "./hooks";
import { useVisitorId } from "./visitor";

const QUICK_REASONS = [
  "Locked to a sponsor platform",
  "Prize too small",
  "Not my kind of theme",
  "Not enough time",
  "Not eligible",
];

const toneClass = {
  good: "text-signal",
  warn: "text-amber",
  bad: "text-coral",
  muted: "text-zinc-500",
};

export function HackathonCard({
  h,
  isNew,
  now,
  index,
}: {
  h: Doc<"hackathons">;
  isNew: boolean;
  now: number;
  index: number;
}) {
  const mutate = useMutation(api.hackathons.act);
  const visitorId = useVisitorId();
  const act = (a: {
    id: Doc<"hackathons">["_id"];
    kind: "like" | "dismiss" | "entered" | "clear";
    reason?: string;
  }) => (visitorId ? mutate({ ...a, visitorId }) : Promise.resolve());
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState("");
  const [showWhy, setShowWhy] = useState(false);
  const cd = countdown(h.deadlineAt, now);

  const badges: { label: string; tone: "good" | "bad" | "muted" }[] = [];
  if (h.format === "online") badges.push({ label: "Online", tone: "good" });
  else if (h.format === "hybrid")
    badges.push({ label: "Hybrid", tone: "muted" });
  else if (h.format === "in_person")
    badges.push({ label: h.location ?? "In person", tone: "bad" });
  if (h.canadaEligible === "yes")
    badges.push({ label: "Open to Canada", tone: "good" });
  if (h.canadaEligible === "no")
    badges.push({ label: "Not open to Canada", tone: "bad" });
  if (h.requiredPlatform)
    badges.push({ label: `Requires ${h.requiredPlatform}`, tone: "bad" });
  else if (h.openEnded === "yes")
    badges.push({ label: "Open-ended", tone: "good" });
  if (h.teamRules) badges.push({ label: h.teamRules, tone: "muted" });

  const sites = [...new Set(h.sources.map((s) => s.site))];
  const fit = fitSummary(h.score, h.scoreReasons);

  const daysLeft =
    h.deadlineAt && now
      ? Math.max(0, (h.deadlineAt - now) / 86_400_000)
      : undefined;

  return (
    <article
      className={`card-in brackets brackets-r group relative flex flex-col overflow-hidden rounded-md border bg-panel/85 transition hover:bg-panel ${
        isNew ? "border-signal/45" : "border-line hover:border-zinc-700"
      }`}
      style={{
        animationDelay: `${Math.min(index, 12) * 35}ms`,
        ["--bracket" as string]: LEVEL_COLOR[fit.level],
      }}
    >
      {isNew && <span aria-hidden className="scan-line" />}
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{
          background: LEVEL_COLOR[fit.level],
          boxShadow: `0 0 14px ${LEVEL_COLOR[fit.level]}`,
        }}
      />
      <div className="flex flex-col p-5 pl-6">
        <div className="absolute top-4 right-4">
          <ScoreRing score={h.score} label={fit.label} />
        </div>
        <div className="hud flex flex-wrap items-center gap-x-2 gap-y-1 pr-16 text-zinc-500">
          <span className="text-zinc-600">
            #{String(index + 1).padStart(2, "0")}
          </span>
          <span className="truncate">
            via {sites.map(siteLabel).join(" + ")}
          </span>
          {isNew && (
            <span className="flex items-center gap-1.5 text-signal">
              <span className="h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_8px_#5cffb0]" />
              New
            </span>
          )}
          {h.myStatus && (
            <span className="rounded-sm bg-sky/10 px-1.5 py-0.5 text-sky">
              {h.myStatus}
            </span>
          )}
        </div>
        <h3
          className="mt-2 line-clamp-2 pr-16 text-lg leading-snug font-semibold text-zinc-50"
          title={h.name}
        >
          {h.name}
        </h3>
        {(h.organizer || (h.format !== "online" && h.location)) && (
          <p className="mt-0.5 truncate pr-16 text-xs text-zinc-500">
            {[
              h.organizer && `by ${h.organizer}`,
              h.format !== "online" && h.location,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}

        <p className="mt-3 text-sm leading-snug">
          <span
            className="font-semibold"
            style={{ color: LEVEL_COLOR[fit.level] }}
          >
            {fit.label}
          </span>
          {fit.pros.length > 0 && (
            <span className="text-zinc-300">: {fit.pros.join(", ")}.</span>
          )}
          {fit.cons.length > 0 && (
            <span className="text-coral/90"> But {fit.cons.join(", ")}.</span>
          )}
        </p>
        {fit.taste && (
          <p
            className={`mt-1.5 flex items-center gap-1.5 text-xs ${
              fit.taste.positive ? "text-violet-300" : "text-zinc-500"
            }`}
            title="Learned from your likes and dismissals with Supermemory"
          >
            <span aria-hidden>✦</span>
            {fit.taste.text}
          </p>
        )}
        {h.tagline && (
          <p className="mt-2 line-clamp-2 text-sm text-zinc-400">{h.tagline}</p>
        )}

        <dl className="mt-4 grid grid-cols-3 border-y border-line/80 py-2.5">
          <div>
            <dt className="hud text-zinc-600">Prizes</dt>
            <dd className="mt-0.5 font-mono text-base font-semibold text-zinc-50">
              {h.prizeTotalUsd ? formatMoney(h.prizeTotalUsd) : "—"}
            </dd>
          </div>
          <div>
            <dt className="hud text-zinc-600">Closes</dt>
            <dd className="mt-0.5 font-mono text-base font-semibold text-zinc-200">
              {h.deadlineAt ? shortDate(h.deadlineAt) : "—"}
            </dd>
          </div>
          <div>
            <dt className="hud text-zinc-600">Time left</dt>
            <dd
              className={`mt-0.5 font-mono text-base font-semibold ${toneClass[cd.tone]}`}
            >
              {daysLeft === undefined
                ? "—"
                : daysLeft >= 1
                  ? `${Math.floor(daysLeft)}d ${Math.floor((daysLeft % 1) * 24)}h`
                  : cd.text.replace(" left", "")}
            </dd>
          </div>
          {daysLeft !== undefined && (
            <div className="col-span-3 mt-2.5 h-[3px] overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.max(3, Math.min(100, (daysLeft / 45) * 100))}%`,
                  background:
                    cd.tone === "good"
                      ? "#5cffb0"
                      : cd.tone === "warn"
                        ? "#ffb547"
                        : "#ff6b7d",
                }}
              />
            </div>
          )}
        </dl>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {badges.map((b) => (
            <span
              key={b.label}
              className={`rounded-sm border px-1.5 py-0.5 text-[11px] ${
                b.tone === "good"
                  ? "border-signal/25 text-signal/90"
                  : b.tone === "bad"
                    ? "border-coral/30 text-coral"
                    : "border-line text-zinc-400"
              }`}
            >
              {b.label}
            </span>
          ))}
          {h.themes.slice(0, 3).map((t) => (
            <span
              key={t}
              className="rounded-sm bg-white/[0.04] px-1.5 py-0.5 text-[11px] text-zinc-400"
            >
              {t}
            </span>
          ))}
        </div>

        {showWhy && (
          <ul className="mt-3 grid gap-1 rounded-sm bg-black/30 p-3 text-xs">
            {h.scoreReasons.map((r) => (
              <li key={r.label} className="flex justify-between gap-3">
                <span className="text-zinc-300">{r.label}</span>
                <span
                  className={`font-mono ${r.points >= 0 ? "text-signal" : "text-coral"}`}
                >
                  {r.points > 0 ? "+" : ""}
                  {r.points}
                </span>
              </li>
            ))}
            <li className="mt-1 flex justify-between gap-3 border-t border-line pt-1.5">
              <span className="text-zinc-500">Base 50, total</span>
              <span className="font-mono text-zinc-100">{h.score}</span>
            </li>
            {!h.enrichedAt && (
              <li className="text-zinc-500">
                Rules page not read yet; eligibility may change.
              </li>
            )}
          </ul>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowWhy((s) => !s)}
            className="hud mr-auto w-full py-1 text-left text-zinc-500 transition hover:text-signal min-[460px]:w-auto"
          >
            {showWhy ? "− Hide score" : "+ Why this score"}
          </button>
          {h.deadlineAt && (
            <IconButton
              label="Add deadline to calendar"
              onClick={() => downloadIcs(h)}
            >
              <CalendarIcon />
            </IconButton>
          )}
          <IconButton
            label={h.myStatus === "liked" ? "Unlike" : "Like"}
            active={h.myStatus === "liked"}
            onClick={() =>
              act({
                id: h._id,
                kind: h.myStatus === "liked" ? "clear" : "like",
              })
            }
          >
            ♥
          </IconButton>
          <IconButton
            label={h.myStatus === "entered" ? "Unmark entered" : "Mark entered"}
            active={h.myStatus === "entered"}
            onClick={() =>
              act({
                id: h._id,
                kind: h.myStatus === "entered" ? "clear" : "entered",
              })
            }
          >
            ✓
          </IconButton>
          <IconButton
            label={h.myStatus === "dismissed" ? "Restore" : "Dismiss"}
            active={h.myStatus === "dismissed"}
            onClick={() =>
              h.myStatus === "dismissed"
                ? act({ id: h._id, kind: "clear" })
                : setDismissing(true)
            }
          >
            ✕
          </IconButton>
          <a
            href={h.url}
            target="_blank"
            rel="noreferrer"
            className="ml-auto rounded-md bg-zinc-100 px-3 py-1.5 font-display text-[11px] font-bold tracking-wide text-ink transition hover:bg-signal"
          >
            OPEN ↗
          </a>
        </div>
      </div>

      {dismissing && (
        <div className="absolute inset-0 z-10 flex flex-col bg-ink/95 p-5 pl-6 backdrop-blur-sm">
          <p className="text-sm font-medium">Why dismiss {h.name}?</p>
          <p className="text-xs text-zinc-500">
            Optional. Radar remembers this to learn your taste.
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {QUICK_REASONS.map((r) => (
              <button
                key={r}
                onClick={() => setReason(r)}
                className={`rounded-md border px-2 py-1 text-xs ${
                  reason === r
                    ? "border-signal text-signal"
                    : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Or write your own reason"
            maxLength={300}
            className="mt-3 rounded-md border border-line bg-black/40 px-3 py-2 text-sm outline-none focus:border-zinc-500"
          />
          <div className="mt-auto flex justify-end gap-2 pt-3">
            <button
              onClick={() => setDismissing(false)}
              className="px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              onClick={async () => {
                await act({
                  id: h._id,
                  kind: "dismiss",
                  reason: reason || undefined,
                });
                setDismissing(false);
              }}
              className="rounded-md bg-coral px-3 py-1.5 text-xs font-semibold text-ink hover:brightness-110"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function downloadIcs(h: Doc<"hackathons">) {
  const ics = buildIcs(
    [
      {
        id: h._id,
        name: h.name,
        url: h.url,
        deadlineAt: h.deadlineAt,
        prizeSummary: h.prizeSummary,
      },
    ],
    h.name,
    Date.now(),
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `${h.name.replace(/[^\w-]+/g, "-").slice(0, 60)}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function CalendarIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      className="h-3.5 w-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden
    >
      <rect x="2" y="3" width="12" height="11" rx="1.5" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </svg>
  );
}

function IconButton({
  children,
  label,
  active,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={`grid h-8 w-8 place-items-center rounded-md border text-sm transition ${
        active
          ? "border-signal/60 bg-signal/10 text-signal shadow-[0_0_12px_-2px_rgba(92,255,176,0.6)]"
          : "border-line text-zinc-400 hover:border-zinc-500 hover:text-zinc-100"
      }`}
    >
      {children}
    </button>
  );
}

function ScoreRing({ score, label }: { score: number; label: string }) {
  const pct = Math.max(0, Math.min(150, score)) / 150;
  const r = 22;
  const c = 2 * Math.PI * r;
  const color = LEVEL_COLOR[fitLevel(score)];
  return (
    <div
      className="relative h-14 w-14 shrink-0"
      title={`${label}: score ${score}`}
    >
      <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90">
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke="#16232a"
          strokeWidth="3"
        />
        <circle
          cx="28"
          cy="28"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          style={{ filter: `drop-shadow(0 0 4px ${color})` }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mono text-sm font-bold text-zinc-50">
        {score}
      </span>
    </div>
  );
}

const LEVEL_COLOR = {
  great: "#5cffb0",
  good: "#c6ff6b",
  maybe: "#ffb547",
  poor: "#ff6b7d",
} as const;

const SITE_LABELS: Record<string, string> = {
  devpost: "Devpost",
  mlh: "MLH",
  luma: "Luma",
  devfolio: "Devfolio",
  dorahacks: "DoraHacks",
  starfield: "lablab.ai",
};

function siteLabel(site: string) {
  return SITE_LABELS[site] ?? site;
}

function formatMoney(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n.toLocaleString()}`;
}
