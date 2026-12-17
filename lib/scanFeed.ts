// Pure helpers for the live scan ticker: turn the scraper's run log (the
// reactive `scrapeState.status` query) into the lines of the scan in progress,
// or a summary of the last one. Kept free of React so they are easy to test.

import { siteLabel } from "./cards";

export type FeedRun = {
  _id: string;
  source: string;
  kind: "listing" | "enrich";
  status: "running" | "ok" | "skipped" | "error";
  startedAt: number;
  finishedAt?: number;
  found?: number;
  inserted?: number;
  note?: string;
};

export type FeedLine = {
  id: string;
  state: FeedRun["status"];
  /** Who is reporting: "Devpost", or "Rules page" for a detail-page read. */
  label: string;
  text: string;
};

/** Runs of one scan follow each other at once; a longer pause starts a new scan. */
const SAME_SCAN_GAP_MS = 30_000;
/** A run still marked running after this long has died; stop calling it live. */
const RUN_STALE_MS = 6 * 60 * 1000;

/** The runs of the most recent scan, oldest first. `runs` is newest first. */
export function latestScan(runs: FeedRun[]): FeedRun[] {
  const scan: FeedRun[] = [];
  for (const run of runs) {
    const next = scan[0];
    if (
      next &&
      next.startedAt - (run.finishedAt ?? run.startedAt) > SAME_SCAN_GAP_MS
    )
      break;
    scan.unshift(run);
  }
  return scan;
}

const isLive = (r: FeedRun, now: number) =>
  r.status === "running" && now - r.startedAt < RUN_STALE_MS;

export function feedLine(run: FeedRun, now: number): FeedLine {
  // A run that never finished is shown as stopped, not as still working.
  const state =
    run.status === "running" && !isLive(run, now) ? "error" : run.status;
  const line = (label: string, text: string): FeedLine => ({
    id: run._id,
    state,
    label,
    text,
  });
  if (run.kind === "enrich") {
    const name = run.note?.split(": ")[0];
    switch (state) {
      case "running":
        return line("Rules page", `reading ${run.source}…`);
      case "ok":
        return line("Rules page", name ? `read for ${name}` : "read");
      case "skipped":
        return line("Rules page", "skipped, monthly budget reached");
      case "error":
        return line("Rules page", "couldn't be read this time");
    }
  }
  const label = siteLabel(run.source);
  switch (state) {
    case "running":
      return line(label, "reading listings…");
    case "ok": {
      const found = run.found ?? 0;
      const added = run.inserted ?? 0;
      return line(label, `${found} found, ${added === 0 ? "none" : added} new`);
    }
    case "skipped":
      return run.source === "all"
        ? line("Scanner", "not switched on yet")
        : line(label, "skipped, monthly budget reached");
    case "error":
      return line(label, "couldn't be read this time");
  }
}

export type ScanFeed = {
  /** A scan is reporting in right now. */
  active: boolean;
  startedAt?: number;
  /** When the last run of the scan finished; undefined while active. */
  finishedAt?: number;
  lines: FeedLine[];
  /** Totals over the sources that answered. */
  found: number;
  added: number;
};

/** The scan to show in the ticker: the one running, or else the last one. */
export function scanFeed(runs: FeedRun[], now: number): ScanFeed {
  const scan = latestScan(runs);
  const active = scan.some((r) => isLive(r, now));
  const listings = scan.filter(
    (r) => r.kind === "listing" && r.status === "ok",
  );
  const last = scan[scan.length - 1];
  return {
    active,
    startedAt: scan[0]?.startedAt,
    finishedAt: active ? undefined : (last?.finishedAt ?? last?.startedAt),
    lines: scan.map((r) => feedLine(r, now)),
    found: listings.reduce((n, r) => n + (r.found ?? 0), 0),
    added: listings.reduce((n, r) => n + (r.inserted ?? 0), 0),
  };
}
