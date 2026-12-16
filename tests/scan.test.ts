import { describe, expect, it } from "vitest";
import {
  MANUAL_SCAN_COOLDOWN_MS,
  SCAN_STALE_MS,
  decideManualScan,
  scanMessage,
  scanNotice,
} from "../convex/lib/scan";

const NOW = Date.UTC(2026, 11, 16, 12);
const MIN = 60_000;

describe("decideManualScan", () => {
  it("starts a scan when nothing ran recently", () => {
    expect(decideManualScan({}, NOW)).toEqual({ start: true });
    expect(
      decideManualScan(
        { lastClaimAt: NOW - 11 * MIN, lastClaimDone: true, lastListingOkAt: NOW - 4 * 60 * MIN },
        NOW,
      ),
    ).toEqual({ start: true });
  });

  it("answers 'fresh' after a scheduled scan, with when it ran", () => {
    // Nobody pressed the button: only the cron read a listing page.
    const d = decideManualScan({ lastListingOkAt: NOW - 4 * MIN }, NOW);
    expect(d).toEqual({
      start: false,
      state: "fresh",
      lastScanAt: NOW - 4 * MIN,
      retryAt: NOW + 6 * MIN,
    });
    if (d.start) throw new Error("expected a refusal");
    expect(scanMessage(d, NOW)).toBe("Already fresh, scanned 4 min ago.");
    expect(scanNotice(d, NOW)).toEqual({
      label: "Already fresh",
      text: "Scanned 4 min ago. Your matches are up to date.",
    });
  });

  it("refuses a second press while the first scan is still running", () => {
    // The first press has claimed the scan but no run row exists yet.
    const d = decideManualScan({ lastClaimAt: NOW - 200, lastClaimDone: false }, NOW);
    expect(d.start).toBe(false);
    if (!d.start) {
      expect(d.state).toBe("running");
      expect(scanMessage(d, NOW)).toMatch(/already running/);
    }
  });

  it("treats a scheduled scan in progress as running", () => {
    const d = decideManualScan({ runningSince: NOW - 20_000 }, NOW);
    expect(d.start === false && d.state).toBe("running");
  });

  it("stops waiting for a scan that never reported finishing", () => {
    const crashed = { lastClaimAt: NOW - SCAN_STALE_MS - 1, lastClaimDone: false };
    const d = decideManualScan(crashed, NOW);
    expect(d.start === false && d.state).toBe("cooldown");
    expect(
      decideManualScan({ ...crashed, lastClaimAt: NOW - MANUAL_SCAN_COOLDOWN_MS }, NOW),
    ).toEqual({ start: true });
  });

  it("keeps the cooldown after a forced scan that read nothing", () => {
    // e.g. the monthly budget was reached, so no listing run succeeded.
    const d = decideManualScan({ lastClaimAt: NOW - 3 * MIN, lastClaimDone: true }, NOW);
    expect(d.start === false && d.state).toBe("cooldown");
    if (!d.start) {
      expect(scanMessage(d, NOW)).toBe("Scanned 3 min ago. The next scan opens in 7 min.");
    }
  });

  it("never lets a run older than the cooldown block a scan", () => {
    expect(
      decideManualScan(
        { lastListingOkAt: NOW - MANUAL_SCAN_COOLDOWN_MS, runningSince: NOW - SCAN_STALE_MS },
        NOW,
      ),
    ).toEqual({ start: true });
  });
});

describe("scanMessage", () => {
  it("reads naturally right after a scan", () => {
    const d = decideManualScan({ lastListingOkAt: NOW - 20_000 }, NOW);
    if (d.start) throw new Error("expected a refusal");
    expect(scanMessage(d, NOW)).toBe("Already fresh, scanned moments ago.");
  });

  it("never says a scan opens in 0 min", () => {
    const d = decideManualScan(
      { lastClaimAt: NOW - MANUAL_SCAN_COOLDOWN_MS + 5_000, lastClaimDone: true },
      NOW,
    );
    if (d.start) throw new Error("expected a refusal");
    expect(scanMessage(d, NOW)).toBe("Scanned 9 min ago. The next scan opens in 1 min.");
  });
});
