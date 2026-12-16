"use client";

import type { FeedLine, ScanFeed } from "@/lib/scanFeed";

// The scan feed under the "Scan now" button. While a scan runs (pressed or
// scheduled) each source reports in on its own line as the scraper writes its
// run log; a few seconds after the last one it settles to a one-line summary
// of that scan. Everything shown comes from the reactive scrapeState.status
// query, so it is the same for every open tab.

/** How long the full feed stays open after the last source has reported. */
const SETTLE_MS = 6000;

const DOT: Record<FeedLine["state"], string> = {
  running: "ping-soft bg-sky",
  ok: "bg-signal",
  skipped: "bg-zinc-500",
  error: "bg-coral",
};

const count = (n: number, noun: string) => `${n} ${noun}`;

export function ScanTicker({
  feed,
  now,
  pressedAt,
}: {
  /** undefined while the run log is loading. */
  feed: ScanFeed | undefined;
  now: number;
  /** When this visitor pressed "Scan now", while that press is in flight. */
  pressedAt: number | null;
}) {
  if (!feed || now === 0)
    return (
      <div className={BOX} aria-hidden>
        <div className="skeleton h-3 w-32" />
        <div className="skeleton mt-2 h-3 w-4/5" />
      </div>
    );

  // A press shows only what that press has started; the previous scan's
  // lines would read as if they had just happened.
  const fresh = pressedAt !== null && (feed.startedAt ?? 0) < pressedAt - 1000;
  const lines = fresh ? [] : feed.lines;
  const live = pressedAt !== null || feed.active;
  const settling =
    !live && feed.finishedAt !== undefined && now - feed.finishedAt < SETTLE_MS;
  const totals =
    lines.length > 0 && feed.found > 0
      ? `${count(feed.found, "found")} · ${count(feed.added, "new")}`
      : null;

  return (
    <div className={BOX} role="log" aria-label="Scan feed">
      <p className="hud flex items-center gap-2">
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {live && (
            <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-sky" />
          )}
          <span
            className={`relative inline-flex h-1.5 w-1.5 rounded-full ${live ? "bg-sky" : "bg-signal-dim"}`}
          />
        </span>
        <span className={live ? "text-sky" : "text-mute"}>
          {live ? "Scan feed · live" : settling ? "Scan complete" : "Last scan"}
        </span>
        {totals && !live && (
          <span className="ml-auto text-faint">{totals}</span>
        )}
      </p>
      {live || settling ? (
        <ul className="mt-2 grid gap-1 text-xs">
          {lines.map((l) => (
            <li key={l.id} className="reveal flex items-center gap-2">
              <span
                aria-hidden
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[l.state]}`}
              />
              <span className="min-w-0 truncate">
                <span className="font-medium text-zinc-100">{l.label}</span>
                <span
                  className={
                    l.state === "running" ? "text-sky" : "text-zinc-300"
                  }
                >
                  : {l.text}
                </span>
              </span>
            </li>
          ))}
          {live && !lines.some((l) => l.state === "running") && (
            <li className="flex items-center gap-2 text-mute">
              <span
                aria-hidden
                className="ping-soft h-1.5 w-1.5 shrink-0 rounded-full bg-sky"
              />
              {lines.length === 0 ? "Contacting sources…" : "Next source…"}
            </li>
          )}
        </ul>
      ) : lines.length === 0 ? (
        <p className="mt-1.5 text-xs text-mute">
          No scans yet. Press Scan now to run one.
        </p>
      ) : (
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-mute">
          {lines.map((l, i) => (
            <span key={l.id}>
              {i > 0 && <span className="text-faint"> · </span>}
              <span className={l.state === "error" ? "text-coral" : ""}>
                <span className="text-zinc-300">{l.label}</span>: {l.text}
              </span>
            </span>
          ))}
        </p>
      )}
    </div>
  );
}

const BOX =
  "mt-5 max-w-xl rounded-md border border-line bg-panel/60 px-3.5 py-2.5";
