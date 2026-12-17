// Pure rules for the public "Scan now" button. A forced scan spends Firecrawl
// credits, so it only starts when the data is not already fresh, nothing is
// running, and nobody forced a scan in the last few minutes. No Convex imports
// here, so the rules are easy to unit test (and the sample-data preview uses
// the very same function).

/** Minimum gap between forced scans, and how long a finished scan counts as fresh. */
export const MANUAL_SCAN_COOLDOWN_MS = 10 * 60 * 1000;
/** A scan that never reported finishing is treated as over after this long. */
export const SCAN_STALE_MS = 6 * 60 * 1000;

export type ScanState = {
  /** When "Scan now" last started a scan, and whether that scan has finished. */
  lastClaimAt?: number;
  lastClaimDone?: boolean;
  /** Start of a scrape run still marked running (pressed or scheduled). */
  runningSince?: number;
  /** Start of the latest listing scrape that succeeded (pressed or scheduled). */
  lastListingOkAt?: number;
};

export type ScanDecision =
  | { start: true }
  | {
      start: false;
      /** running: a scan is in progress. fresh: listings were just read.
          cooldown: a forced scan ran recently but read nothing new. */
      state: "running" | "fresh" | "cooldown";
      /** When the scan this answer refers to started. */
      lastScanAt: number;
      /** When pressing the button will start a scan again. */
      retryAt: number;
    };

const within = (t: number | undefined, ms: number, now: number): t is number =>
  t !== undefined && now - t < ms;

export function decideManualScan(s: ScanState, now: number): ScanDecision {
  const retryAt =
    Math.max(s.lastClaimAt ?? 0, s.lastListingOkAt ?? 0, s.runningSince ?? 0) +
    MANUAL_SCAN_COOLDOWN_MS;
  if (!s.lastClaimDone && within(s.lastClaimAt, SCAN_STALE_MS, now)) {
    return { start: false, state: "running", lastScanAt: s.lastClaimAt, retryAt };
  }
  if (within(s.runningSince, SCAN_STALE_MS, now)) {
    return { start: false, state: "running", lastScanAt: s.runningSince, retryAt };
  }
  if (within(s.lastListingOkAt, MANUAL_SCAN_COOLDOWN_MS, now)) {
    return { start: false, state: "fresh", lastScanAt: s.lastListingOkAt, retryAt };
  }
  if (within(s.lastClaimAt, MANUAL_SCAN_COOLDOWN_MS, now)) {
    return { start: false, state: "cooldown", lastScanAt: s.lastClaimAt, retryAt };
  }
  return { start: true };
}

/** "4 min", "1 min"; under a minute rounds up to "1 min" when counting down. */
function minutes(ms: number, roundUp = false) {
  const m = roundUp ? Math.ceil(ms / 60_000) : Math.floor(ms / 60_000);
  return `${Math.max(1, m)} min`;
}

type Refusal = Omit<Exclude<ScanDecision, { start: true }>, "start">;

const ago = (d: Refusal, now: number) => {
  const age = now - d.lastScanAt;
  return age < 60_000 ? "moments ago" : `${minutes(age)} ago`;
};

/** What a visitor is told when a press does not start a scan. Never an error. */
export function scanNotice(d: Refusal, now: number): { label: string; text: string } {
  switch (d.state) {
    case "running":
      return { label: "Scan in progress", text: "Sources are reporting in now." };
    case "fresh":
      return {
        label: "Already fresh",
        text: `Scanned ${ago(d, now)}. Your matches are up to date.`,
      };
    case "cooldown":
      return {
        label: "Just scanned",
        text: `Scanned ${ago(d, now)}. The next scan opens in ${minutes(d.retryAt - now, true)}.`,
      };
  }
}

/** The same answer as one sentence, for the /scan endpoint and older open tabs. */
export function scanMessage(d: Refusal, now: number) {
  switch (d.state) {
    case "running":
      return "A scan is already running. Sources are reporting in now.";
    case "fresh":
      return `Already fresh, scanned ${ago(d, now)}.`;
    case "cooldown":
      return scanNotice(d, now).text;
  }
}
