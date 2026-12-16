"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { fitSummary } from "@/convex/lib/fit";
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
  good: "text-emerald-300",
  warn: "text-amber-300",
  bad: "text-rose-300",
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

  return (
    <article
      className={`card-in group relative flex flex-col rounded-2xl border bg-zinc-900/60 p-5 backdrop-blur transition hover:border-zinc-600 ${
        isNew
          ? "border-emerald-500/50 shadow-[0_0_0_1px_rgba(52,211,153,0.15),0_10px_40px_-10px_rgba(52,211,153,0.25)]"
          : "border-zinc-800"
      }`}
      style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}
    >
      <div className="flex items-start gap-4">
        <ScoreRing score={h.score} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {isNew && (
              <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-emerald-300 uppercase">
                New
              </span>
            )}
            {h.myStatus && (
              <span className="rounded-full bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-sky-300 uppercase">
                {h.myStatus}
              </span>
            )}
          </div>
          <h3
            className="mt-1 line-clamp-2 text-base leading-snug font-semibold text-zinc-50"
            title={h.name}
          >
            {h.name}
          </h3>
          <p className="truncate text-xs text-zinc-400">
            {h.organizer ? `by ${h.organizer}` : sites.join(", ")}
            {h.startsAt && ` · ${shortDate(h.startsAt)}`}
            {h.deadlineAt && ` → ${shortDate(h.deadlineAt)}`}
          </p>
        </div>
        <div className="text-right">
          <div className="font-mono text-lg font-semibold text-zinc-50">
            {h.prizeTotalUsd ? formatMoney(h.prizeTotalUsd) : "—"}
          </div>
          <div className="text-[11px] text-zinc-500">
            prizes
            <span className="block sm:inline">
              <span className="hidden sm:inline"> · </span>via{" "}
              {sites.map(siteLabel).join(" + ")}
            </span>
          </div>
        </div>
      </div>

      <p className="mt-3 text-sm leading-snug">
        <span className={`font-semibold ${FIT_TONE[fit.level]}`}>
          {fit.label}
        </span>
        {fit.pros.length > 0 && (
          <span className="text-zinc-300">: {fit.pros.join(", ")}.</span>
        )}
        {fit.cons.length > 0 && (
          <span className="text-rose-300/90"> But {fit.cons.join(", ")}.</span>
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

      <div className="mt-3 flex flex-wrap gap-1.5">
        {badges.map((b) => (
          <span
            key={b.label}
            className={`rounded-md border px-2 py-0.5 text-[11px] ${
              b.tone === "good"
                ? "border-emerald-500/30 text-emerald-300"
                : b.tone === "bad"
                  ? "border-rose-500/30 text-rose-300"
                  : "border-zinc-700 text-zinc-400"
            }`}
          >
            {b.label}
          </span>
        ))}
        {h.themes.slice(0, 3).map((t) => (
          <span
            key={t}
            className="rounded-md bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400"
          >
            {t}
          </span>
        ))}
      </div>

      <button
        onClick={() => setShowWhy((s) => !s)}
        className="mt-3 self-start text-[11px] text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline"
      >
        {showWhy ? "Hide" : "Why"} this score
      </button>
      {showWhy && (
        <ul className="mt-2 grid gap-1 text-xs">
          {h.scoreReasons.map((r) => (
            <li key={r.label} className="flex justify-between gap-3">
              <span className="text-zinc-300">{r.label}</span>
              <span
                className={`font-mono ${r.points >= 0 ? "text-emerald-300" : "text-rose-300"}`}
              >
                {r.points > 0 ? "+" : ""}
                {r.points}
              </span>
            </li>
          ))}
          {!h.enrichedAt && (
            <li className="text-zinc-500">
              Rules page not read yet; eligibility may change.
            </li>
          )}
        </ul>
      )}

      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
        <span
          className={`mr-auto basis-full font-mono text-xs min-[420px]:basis-auto ${toneClass[cd.tone]}`}
        >
          {cd.text}
        </span>
        <>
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
        </>
        <a
          href={h.url}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-900 transition hover:bg-white"
        >
          Open ↗
        </a>
      </div>

      {dismissing && (
        <div className="absolute inset-0 z-10 flex flex-col rounded-2xl bg-zinc-950/95 p-5">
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
                    ? "border-emerald-400 text-emerald-300"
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
            className="mt-3 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-zinc-500"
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
              className="rounded-lg bg-rose-500/90 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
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
    [{ id: h._id, name: h.name, url: h.url, deadlineAt: h.deadlineAt, prizeSummary: h.prizeSummary }],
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
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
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
      className={`grid h-8 w-8 place-items-center rounded-lg border text-sm transition ${
        active
          ? "border-emerald-400/60 bg-emerald-400/10 text-emerald-300"
          : "border-zinc-700 text-zinc-400 hover:border-zinc-500 hover:text-zinc-100"
      }`}
    >
      {children}
    </button>
  );
}

function ScoreRing({ score }: { score: number }) {
  const pct = Math.max(0, Math.min(150, score)) / 150;
  const r = 20;
  const c = 2 * Math.PI * r;
  const color =
    score >= 110
      ? "#34d399"
      : score >= 80
        ? "#a3e635"
        : score >= 40
          ? "#fbbf24"
          : "#fb7185";
  return (
    <div className="relative h-12 w-12 shrink-0" title={`Fit score ${score}`}>
      <svg viewBox="0 0 48 48" className="h-12 w-12 -rotate-90">
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke="#27272a"
          strokeWidth="4"
        />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-mono text-xs font-semibold">
        {score}
      </span>
    </div>
  );
}

const FIT_TONE = {
  great: "text-emerald-300",
  good: "text-lime-300",
  maybe: "text-amber-300",
  poor: "text-rose-300",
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
