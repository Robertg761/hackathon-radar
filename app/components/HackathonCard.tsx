"use client";

import { useMutation } from "convex/react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { fitLevel, fitSummary } from "@/convex/lib/fit";
import { buildIcs } from "@/convex/lib/ics";
import {
  signed,
  tasteDeltaLabel,
  type ReactionKind,
} from "@/convex/lib/taste";
import { cardEligibility, cardTags, siteLabel, type TagTone } from "@/lib/cards";
import { countdown, shortDate, useEntrance } from "./hooks";
import {
  ArrowOutIcon,
  CalendarIcon,
  CheckIcon,
  ChevronIcon,
  HeartIcon,
  UndoIcon,
  XIcon,
} from "./icons";
import { useToast } from "./Toasts";
import { useVisitorId } from "./visitor";

const QUICK_REASONS = [
  "Requires a platform I don’t have",
  "Prize too small",
  "Not my kind of theme",
  "Not enough time",
  "Not eligible",
];

type Status = "liked" | "entered" | "dismissed";
type Kind = "like" | "dismiss" | "entered" | "clear";

const KIND_FOR: Record<Status, Kind> = {
  liked: "like",
  entered: "entered",
  dismissed: "dismiss",
};

const toneClass = {
  good: "text-signal",
  warn: "text-amber",
  bad: "text-coral",
  muted: "text-mute",
};

const TAG_TONE: Record<TagTone, string> = {
  good: "border-signal/30 bg-signal/[0.06] text-signal",
  bad: "border-coral/35 bg-coral/[0.06] text-coral",
  neutral: "text-zinc-300",
  theme: "border-transparent bg-white/[0.06] text-zinc-300",
};

const STATUS_PILL: Record<Status, string> = {
  liked: "bg-signal/10 text-signal",
  entered: "bg-sky/10 text-sky",
  dismissed: "bg-coral/10 text-coral",
};

export function HackathonCard({
  h,
  isNew,
  now,
  index,
  learning,
  tasteDelta,
  scoreDelta,
  country,
}: {
  h: Doc<"hackathons"> & { eligible?: string };
  isNew: boolean;
  now: number;
  index: number;
  /** Radar is still learning from the visitor's latest reaction to this card. */
  learning?: ReactionKind;
  /** Points the latest taste update moved this card's score by. */
  tasteDelta?: number;
  /** Points the visitor's latest preference change moved this card's score by. */
  scoreDelta?: number;
  /** The visitor's country, for the eligibility tag. */
  country: string;
}) {
  const mutate = useMutation(api.hackathons.act);
  const visitorId = useVisitorId();
  const toast = useToast();
  const whyId = useId();
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState("");
  const [showWhy, setShowWhy] = useState(false);
  // The pressed state shows at once; the server confirms a moment later.
  const [pending, setPending] = useState<Status | "none" | null>(null);
  const dismissButton = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const cd = countdown(h.deadlineAt, now);
  const entrance = useEntrance("card-in");

  // In a single column the score breakdown opens inside the card. In two
  // columns that would stretch the card beside it, so there it hangs below
  // the card as a tray over whatever is underneath, and closes on a click
  // anywhere outside the card. Escape closes it in both layouts.
  useEffect(() => {
    if (!showWhy) return;
    const onDown = (e: PointerEvent) => {
      if (!window.matchMedia(COLS2_QUERY).matches) return;
      if (!card.current?.contains(e.target as Node)) setShowWhy(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowWhy(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [showWhy]);

  const serverStatus = h.myStatus as Status | undefined;
  const status =
    pending === null ? serverStatus : pending === "none" ? undefined : pending;

  const send = async (kind: Kind, why?: string) => {
    if (!visitorId) return;
    setPending(kind === "clear" ? "none" : STATUS_AFTER[kind]);
    try {
      await mutate({ id: h._id, kind, reason: why, visitorId });
    } finally {
      setPending(null);
    }
  };

  /** Change this card's status, confirm it in a toast, and offer Undo. */
  const act = async (kind: Kind, why?: string) => {
    const before = status;
    try {
      await send(kind, why);
    } catch {
      toast({
        key: `act-${h._id}`,
        tone: "coral",
        label: "Couldn't save that",
        text: "Check your connection and try again.",
      });
      return;
    }
    const undo = () =>
      void mutateUndo(before ? KIND_FOR[before] : "clear").catch(() => {});
    const mutateUndo = (k: Kind) =>
      visitorId
        ? mutate({ id: h._id, kind: k, visitorId })
        : Promise.resolve(null);
    const copy = feedback(kind, before, h.name);
    toast({
      key: `act-${h._id}`,
      ...copy,
      action: { label: "Undo", run: undo },
    });
  };

  const tags = cardTags(h);
  const eligibility = cardEligibility(h, country);
  const sites = [...new Set(h.sources.map((s) => s.site))];
  const fit = fitSummary(h.score, h.scoreReasons);
  const color = LEVEL_COLOR[fit.level];

  const daysLeft =
    h.deadlineAt && now
      ? Math.max(0, (h.deadlineAt - now) / 86_400_000)
      : undefined;

  const closeDismiss = () => {
    setDismissing(false);
    setReason("");
    // Hand focus back to the button that opened the panel.
    setTimeout(() => dismissButton.current?.focus(), 0);
  };

  return (
    <article
      ref={card}
      aria-label={`${h.name}. ${fit.label}, score ${h.score}.`}
      data-why={showWhy ? "" : undefined}
      onAnimationEnd={entrance.onAnimationEnd}
      className={`${entrance.className} brackets brackets-r group @container relative flex h-full flex-col rounded-md border transition-colors ${
        isNew ? "border-signal/45" : "border-line hover:border-edge"
      } ${dismissing ? "min-h-[21rem]" : ""} ${
        showWhy
          ? "bg-panel cols2:z-20 cols2:rounded-b-none"
          : "bg-panel/85 hover:bg-panel"
      }`}
      style={{
        animationDelay: entrance.entering
          ? `${Math.min(index, 12) * 35}ms`
          : undefined,
        ["--bracket" as string]: color,
      }}
    >
      {/* Decoration is clipped to the card; the card itself is not, so the
          breakdown tray and tooltips can extend past its edges. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        {isNew && <span className="scan-line" />}
        <span
          className="absolute inset-y-0 left-0 w-[3px]"
          style={{ background: color, boxShadow: `0 0 14px ${color}` }}
        />
      </span>
      {/* While the dismiss panel covers the card, nothing under it can be
          focused or clicked. */}
      <div
        inert={dismissing}
        className="flex flex-1 flex-col p-4 pl-5 sm:p-5 sm:pl-6"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="hud flex flex-wrap items-center gap-x-2 gap-y-1 text-mute">
              <span className="text-faint">
                #{String(index + 1).padStart(2, "0")}
              </span>
              <span className="truncate">
                {sites.map(siteLabel).join(" + ")}
              </span>
              {isNew && (
                <span className="flex items-center gap-1.5 text-signal">
                  <span className="h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_8px_#5cffb0]" />
                  New
                </span>
              )}
              {status && (
                <span
                  className={`rounded-sm px-1.5 py-0.5 ${STATUS_PILL[status]}`}
                >
                  {status}
                </span>
              )}
              {learning && (
                <span
                  className="flex items-center gap-1.5 text-violet-300"
                  title={
                    learning === "clear"
                      ? "Radar is removing this reaction from what it learned about you"
                      : "Radar is learning from this reaction; similar hackathons re-score shortly"
                  }
                >
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-violet-300" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-violet-300" />
                  </span>
                  {learning === "clear" ? "Forgetting" : "Learning"}
                </span>
              )}
            </div>
            <h3 className="mt-1.5 line-clamp-2 text-[17px] leading-snug font-semibold text-zinc-50 sm:text-lg">
              <a
                href={h.url}
                target="_blank"
                rel="noreferrer"
                title={h.name}
                className="decoration-signal/60 underline-offset-4 hover:underline"
              >
                {h.name}
              </a>
            </h3>
            {(h.organizer || (h.format !== "online" && h.location)) && (
              <p className="mt-0.5 truncate text-xs text-mute">
                {[
                  h.organizer && `by ${h.organizer}`,
                  h.format !== "online" && h.location,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>
          <ScoreRing
            score={h.score}
            delta={scoreDelta}
            label={fit.label}
            open={showWhy}
            controls={whyId}
            onToggle={() => setShowWhy((s) => !s)}
          />
        </div>

        <p className="mt-3 text-sm leading-snug">
          <span className="font-semibold" style={{ color }}>
            {fit.label}
          </span>
          {fit.pros.length > 0 && (
            <span className="text-zinc-200">: {fit.pros.join(", ")}.</span>
          )}
          {fit.cons.length > 0 && (
            <span className="text-coral"> But {fit.cons.join(", ")}.</span>
          )}
        </p>
        {(fit.taste || tasteDelta) && (
          <p
            className={`mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${
              fit.taste?.positive ? "text-violet-300" : "text-mute"
            }`}
            title="Learned from your likes and dismissals with Supermemory"
          >
            {fit.taste && (
              <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden>✦</span>
                {fit.taste.text}
              </span>
            )}
            {tasteDelta ? (
              <span
                key={tasteDelta}
                className="taste-flash rounded-sm bg-violet-300/15 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-violet-200"
              >
                {tasteDeltaLabel(tasteDelta, fit.taste?.text)}
              </span>
            ) : null}
          </p>
        )}
        {status === "dismissed" && h.dismissReason && (
          <p className="mt-1.5 line-clamp-2 text-xs text-mute">
            <span className="text-coral">You dismissed this:</span>{" "}
            {h.dismissReason}
          </p>
        )}
        {h.tagline && (
          <p className="mt-2 hidden text-sm text-mute sm:line-clamp-2">
            {h.tagline}
          </p>
        )}

        <div className="mt-3 rounded-md border border-line bg-ink/35 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="hud text-mute">Country estimate</span>
            <span className={"tag " + TAG_TONE[eligibility.tone]}>
              {eligibility.label}
            </span>
          </div>
          {eligibility.excerpt ? (
            <blockquote className="mt-2 border-l border-edge pl-2.5 text-xs leading-relaxed wrap-anywhere text-zinc-200">
              <p className="font-medium text-mute">Organizer excerpt</p>
              <p className="whitespace-pre-line">{eligibility.excerpt}</p>
            </blockquote>
          ) : (
            <p className="mt-1.5 text-xs leading-relaxed text-mute">
              No verified organizer wording yet.
            </p>
          )}
          {eligibility.link && (
            <a
              href={eligibility.link}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-signal underline underline-offset-2 hover:text-zinc-50"
            >
              {eligibility.excerpt ? "Read organizer source" : "Check the event page"}
              <ArrowOutIcon aria-hidden className="h-3 w-3" />
            </a>
          )}
        </div>

        {/* Everything below is pinned to the bottom, so the figures and the
            action row line up across cards in the same row. */}
        <div className="mt-auto pt-3 sm:pt-4">
          <dl className="grid grid-cols-3 gap-x-2 border-y border-line py-2.5">
            <div>
              <dt className="hud text-faint">Prizes</dt>
              <dd className="mt-0.5 font-mono text-[15px] font-semibold text-zinc-50 sm:text-base">
                {h.prizeTotalUsd ? formatMoney(h.prizeTotalUsd) : "—"}
              </dd>
            </div>
            <div>
              <dt className="hud text-faint">Closes</dt>
              <dd className="mt-0.5 font-mono text-[15px] font-semibold text-zinc-200 sm:text-base">
                {h.deadlineAt ? shortDate(h.deadlineAt) : "—"}
              </dd>
            </div>
            <div>
              <dt className="hud text-faint">Time left</dt>
              <dd
                className={`mt-0.5 font-mono text-[15px] font-semibold sm:text-base ${toneClass[cd.tone]}`}
              >
                {daysLeft === undefined
                  ? "—"
                  : daysLeft >= 1
                    ? `${Math.floor(daysLeft)}d ${Math.floor((daysLeft % 1) * 24)}h`
                    : cd.text.replace(" left", "")}
              </dd>
            </div>
            {daysLeft !== undefined && (
              <div
                aria-hidden
                className="col-span-3 mt-2.5 h-[3px] overflow-hidden rounded-full bg-line"
              >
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

          {tags.length > 0 && (
            <ul className="mt-3 flex gap-1.5 overflow-hidden @[26rem]:flex-wrap @[26rem]:overflow-visible">
              {tags.map((t, i) => (
                // Narrow cards keep to one row of tags: four at most, and
                // the fourth shortens to fit.
                <li
                  key={t.label}
                  title={t.label}
                  className={`tag max-w-full ${TAG_TONE[t.tone]} ${
                    i < 3
                      ? "shrink-0 @[26rem]:shrink"
                      : i === 3
                        ? "min-w-0"
                        : "hidden min-w-0 @[26rem]:inline-flex"
                  }`}
                >
                  <span className="truncate">{t.label}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 flex items-center gap-1.5 sm:mt-4">
            <button
              type="button"
              onClick={() => setShowWhy((s) => !s)}
              aria-expanded={showWhy}
              aria-controls={whyId}
              className="hud mr-auto hidden items-center gap-1.5 rounded-sm py-2 tracking-[0.08em] whitespace-nowrap text-mute transition hover:text-signal @[26rem]:flex"
            >
              <ChevronIcon
                className={`h-3 w-3 transition-transform ${showWhy ? "rotate-180" : ""}`}
              />
              {showWhy ? "Hide score" : "Why this score"}
            </button>
            {h.deadlineAt && (
              <IconButton
                label="Add deadline to calendar"
                onClick={() => {
                  downloadIcs(h);
                  toast({
                    key: `ics-${h._id}`,
                    tone: "neutral",
                    label: "Calendar file saved",
                    text: `Open the download to add the ${h.name} deadline.`,
                  });
                }}
              >
                <CalendarIcon />
              </IconButton>
            )}
            <IconButton
              label={status === "liked" ? "Liked. Remove like" : "Like"}
              tip={status === "liked" ? "Unlike" : "Like"}
              tone="signal"
              active={status === "liked"}
              onClick={() => act(status === "liked" ? "clear" : "like")}
            >
              <HeartIcon filled={status === "liked"} />
            </IconButton>
            <IconButton
              label={
                status === "entered"
                  ? "Entered. Unmark entered"
                  : "Mark entered"
              }
              tip={status === "entered" ? "Unmark entered" : "I entered this"}
              tone="sky"
              active={status === "entered"}
              onClick={() => act(status === "entered" ? "clear" : "entered")}
            >
              <CheckIcon />
            </IconButton>
            <IconButton
              ref={dismissButton}
              label={status === "dismissed" ? "Dismissed. Restore" : "Dismiss"}
              tip={status === "dismissed" ? "Restore to matches" : "Dismiss"}
              tone="coral"
              active={status === "dismissed"}
              onClick={() =>
                status === "dismissed" ? act("clear") : setDismissing(true)
              }
            >
              {status === "dismissed" ? <UndoIcon /> : <XIcon />}
            </IconButton>
            <a
              href={h.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${h.name} in a new tab`}
              className="ml-auto inline-flex h-10 items-center gap-1 rounded-md bg-zinc-100 pr-2.5 pl-3.5 font-display text-[11px] font-bold tracking-wide text-ink transition hover:bg-signal active:translate-y-px @[26rem]:ml-0.5"
            >
              OPEN
              <ArrowOutIcon className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>

      {showWhy && !dismissing && (
        <ScoreBreakdown
          id={whyId}
          score={h.score}
          reasons={h.scoreReasons}
          enriched={Boolean(h.enrichedAt)}
          color={color}
        />
      )}

      {dismissing && (
        <DismissPanel
          name={h.name}
          reason={reason}
          setReason={setReason}
          onCancel={closeDismiss}
          onConfirm={async () => {
            setDismissing(false);
            await act("dismiss", reason.trim() || undefined);
            setReason("");
          }}
        />
      )}
    </article>
  );
}

const STATUS_AFTER: Record<Exclude<Kind, "clear">, Status> = {
  like: "liked",
  entered: "entered",
  dismiss: "dismissed",
};

/** Toast copy for an action, given what the card's status was before. */
function feedback(kind: Kind, before: Status | undefined, name: string) {
  switch (kind) {
    case "like":
      return {
        tone: "signal" as const,
        label: "Liked",
        text: `${name} is saved under Liked. Radar learns from this.`,
      };
    case "entered":
      return {
        tone: "sky" as const,
        label: "Marked as entered",
        text: `${name} is now tracked under Entered.`,
      };
    case "dismiss":
      return {
        tone: "coral" as const,
        label: "Dismissed",
        text: `${name} is hidden from your matches.`,
      };
    case "clear":
      return {
        tone: "neutral" as const,
        label:
          before === "dismissed"
            ? "Restored"
            : before === "entered"
              ? "No longer marked entered"
              : "Like removed",
        text:
          before === "dismissed" ? `${name} is back in your matches.` : name,
      };
  }
}

function DismissPanel({
  name,
  reason,
  setReason,
  onCancel,
  onConfirm,
}: {
  name: string;
  reason: string;
  setReason: (r: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === "Escape") onCancel();
      }}
      className="reveal absolute inset-0 z-10 flex flex-col overflow-y-auto rounded-[inherit] bg-ink/[0.97] p-4 pl-5 backdrop-blur-sm sm:p-5 sm:pl-6"
    >
      <p id={titleId} className="line-clamp-2 text-sm font-medium text-zinc-50">
        Why dismiss {name}?
      </p>
      <p className="mt-0.5 text-xs text-mute">
        Optional. Radar remembers the reason to learn your taste.
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {QUICK_REASONS.map((r, i) => (
          <button
            key={r}
            ref={i === 0 ? first : undefined}
            type="button"
            aria-pressed={reason === r}
            onClick={() => setReason(reason === r ? "" : r)}
            className={`rounded-md border px-2.5 py-1.5 text-xs transition ${
              reason === r
                ? "border-signal/70 bg-signal/10 text-signal"
                : "border-edge text-zinc-300 hover:border-zinc-500 hover:text-zinc-50"
            }`}
          >
            {r}
          </button>
        ))}
      </div>
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onConfirm();
        }}
        aria-label="Your own reason"
        placeholder="Or write your own reason"
        maxLength={300}
        className="field mt-3 shrink-0"
      />
      <div className="mt-auto flex justify-end gap-2 pt-3">
        <button
          type="button"
          onClick={onCancel}
          className="btn btn-quiet btn-sm text-sm"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="btn btn-sm border-transparent bg-coral text-sm font-semibold text-ink hover:border-transparent hover:text-ink hover:brightness-110"
        >
          {reason.trim() ? "Dismiss" : "Dismiss without a reason"}
        </button>
      </div>
    </div>
  );
}

function ScoreBreakdown({
  id,
  score,
  reasons,
  enriched,
  color,
}: {
  id: string;
  score: number;
  reasons: { label: string; points: number }[];
  enriched: boolean;
  color: string;
}) {
  const max = Math.max(1, ...reasons.map((r) => Math.abs(r.points)));
  const entrance = useEntrance("reveal");
  return (
    <div
      id={id}
      onAnimationEnd={entrance.onAnimationEnd}
      className={`${entrance.className} relative overflow-hidden rounded-b-md border-inherit bg-panel px-4 pb-4 pl-5 text-xs sm:px-5 sm:pl-6 cols2:absolute cols2:-inset-x-px cols2:top-full cols2:border cols2:border-t-0 cols2:pt-1 cols2:shadow-[0_28px_50px_-10px_rgba(0,0,0,0.9)]`}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 hidden w-[3px] cols2:block"
        style={{ background: color, boxShadow: `0 0 14px ${color}` }}
      />
      <div className="border-t border-line pt-3">
        <p className="hud flex justify-between text-faint">
          <span>Score breakdown</span>
          <span>Points</span>
        </p>
        <ul className="mt-2 grid gap-1.5">
          <li className="flex items-center justify-between gap-3 text-mute">
            <span>Every hackathon starts at</span>
            <span className="font-mono">50</span>
          </li>
          {reasons.map((r) => (
            <li key={r.label} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 text-zinc-200">{r.label}</span>
              <span
                aria-hidden
                className="hidden h-1 w-14 shrink-0 overflow-hidden rounded-full bg-line min-[380px]:block"
              >
                <span
                  className={`block h-full rounded-full ${r.points >= 0 ? "bg-signal" : "bg-coral"}`}
                  style={{ width: `${(Math.abs(r.points) / max) * 100}%` }}
                />
              </span>
              <span
                className={`w-8 shrink-0 text-right font-mono ${r.points >= 0 ? "text-signal" : "text-coral"}`}
              >
                {r.points > 0 ? "+" : r.points < 0 ? "−" : ""}
                {Math.abs(r.points)}
              </span>
            </li>
          ))}
          <li className="mt-0.5 flex justify-between gap-3 border-t border-line pt-2 font-medium">
            <span className="text-zinc-100">Fit score</span>
            <span className="font-mono text-zinc-50">{score}</span>
          </li>
        </ul>
        {!enriched && (
          <p className="mt-2 text-mute">
            Rules page not read yet; eligibility may change.
          </p>
        )}
      </div>
    </div>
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

const ICON_TONE = {
  signal:
    "border-signal/60 bg-signal/[0.12] text-signal shadow-[0_0_12px_-2px_rgba(92,255,176,0.6)]",
  sky: "border-sky/60 bg-sky/[0.12] text-sky shadow-[0_0_12px_-2px_rgba(108,199,255,0.6)]",
  coral:
    "border-coral/60 bg-coral/[0.12] text-coral shadow-[0_0_12px_-2px_rgba(255,107,125,0.6)]",
};
const ICON_HOVER = {
  signal: "hover:border-signal/60 hover:text-signal",
  sky: "hover:border-sky/60 hover:text-sky",
  coral: "hover:border-coral/60 hover:text-coral",
};

function IconButton({
  children,
  label,
  tip,
  tone = "signal",
  active,
  onClick,
  ref,
}: {
  children: React.ReactNode;
  /** Accessible name; says the current state and what pressing does. */
  label: string;
  /** Short visible tooltip. Defaults to the label. */
  tip?: string;
  tone?: keyof typeof ICON_TONE;
  /** Set for toggles (like, entered, dismissed); leave out for plain actions. */
  active?: boolean;
  onClick: () => void;
  ref?: React.Ref<HTMLButtonElement>;
}) {
  // The pop belongs to the press. As a standing class it would replay each
  // time the card is moved in the DOM by a reorder.
  const [pressed, setPressed] = useState(false);
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => {
        setPressed(true);
        onClick();
      }}
      onAnimationEnd={() => setPressed(false)}
      data-tip={tip ?? label}
      aria-label={label}
      aria-pressed={active}
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-md border transition active:translate-y-px ${
        active
          ? `${pressed ? "pop" : ""} ${ICON_TONE[tone]}`
          : `border-edge text-zinc-300 hover:bg-white/[0.04] ${ICON_HOVER[tone]}`
      }`}
    >
      {children}
    </button>
  );
}

function ScoreRing({
  score,
  delta,
  label,
  open,
  controls,
  onToggle,
}: {
  score: number;
  /** Points a preference change just moved the score by, shown briefly. */
  delta?: number;
  label: string;
  open: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const pct = Math.max(0, Math.min(150, score)) / 150;
  const r = 22;
  const c = 2 * Math.PI * r;
  const color = LEVEL_COLOR[fitLevel(score)];
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      aria-label={`${label}, score ${score}${
        delta
          ? `, ${delta > 0 ? "up" : "down"} ${Math.abs(delta)} after your preference change`
          : ""
      }. ${open ? "Hide" : "Show"} why`}
      data-tip={open ? "Hide the breakdown" : "Why this score?"}
      data-tip-side="end"
      className="group/ring -mt-0.5 flex shrink-0 flex-col items-center gap-0.5 rounded-md"
    >
      <span className="relative block h-[52px] w-[52px] transition-transform group-hover/ring:scale-105 sm:h-14 sm:w-14">
        <svg viewBox="0 0 56 56" className="h-full w-full -rotate-90">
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
            strokeDasharray={`${(c * pct).toFixed(2)} ${c.toFixed(2)}`}
            style={{ filter: `drop-shadow(0 0 4px ${color})` }}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center font-mono text-sm font-bold text-zinc-50">
          {score}
        </span>
        {/* Same chip as the violet taste note, in the colours of a plain
            gain or loss: violet is kept for what Radar learned. */}
        {delta ? (
          <span
            key={delta}
            title="Change from your preference update"
            className={`score-delta absolute -top-2 right-[62%] rounded-sm px-1.5 py-0.5 font-mono text-[11px] leading-[1.35] whitespace-nowrap ring-1 ${
              delta > 0
                ? "bg-[#0b241b] text-signal ring-signal/45"
                : "bg-[#2a1016] text-coral ring-coral/45"
            }`}
          >
            {signed(delta)}
          </span>
        ) : null}
      </span>
      <span className="hud flex items-center gap-0.5 tracking-[0.1em] text-mute transition-colors group-hover/ring:text-signal @[26rem]:hidden">
        Why
        <ChevronIcon
          className={`h-2.5 w-2.5 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </span>
    </button>
  );
}

/** Where the card grid has two columns. Mirrors `cols2:` in globals.css. */
const COLS2_QUERY =
  "(min-width: 48rem) and (max-width: 63.999rem), (min-width: 80rem)";

const LEVEL_COLOR = {
  great: "#5cffb0",
  good: "#c6ff6b",
  maybe: "#ffb547",
  poor: "#ff6b7d",
} as const;

function formatMoney(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n.toLocaleString()}`;
}
