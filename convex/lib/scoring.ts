// Pure scoring: rank a hackathon against a visitor's preferences and explain why.
// Every point added or removed comes with a human-readable reason for the UI.

import type { Format, TriState } from "./normalize";

export type Preferences = {
  country: string;
  preferOnline: boolean;
  avoidPlatformLockIn: boolean;
  requireFreeStack: boolean;
  minBuildDays: number;
  prizeWeight: number; // 0..2 multiplier on prize points
};

export const DEFAULT_PREFERENCES: Preferences & { hideDismissed: boolean } = {
  country: "Canada",
  preferOnline: true,
  avoidPlatformLockIn: true,
  requireFreeStack: true,
  minBuildDays: 5,
  prizeWeight: 1,
  hideDismissed: true,
};

export type Scorable = {
  format: Format;
  canadaEligible: TriState;
  openEnded: TriState;
  freeStack: TriState;
  requiredPlatform?: string;
  prizeTotalUsd?: number;
  deadlineAt?: number;
  tasteBoost?: number;
  tasteReason?: string;
};

export type Reason = { label: string; points: number };

const DAY = 24 * 60 * 60 * 1000;
const BASE = 50;

export function daysLeft(deadlineAt: number | undefined, now: number) {
  if (deadlineAt === undefined) return undefined;
  return (deadlineAt - now) / DAY;
}

export function scoreHackathon(
  h: Scorable,
  prefs: Preferences,
  now: number,
): { score: number; reasons: Reason[] } {
  const reasons: Reason[] = [];
  const add = (points: number, label: string) => {
    if (points !== 0) reasons.push({ label, points: Math.round(points) });
  };

  // Online vs in person.
  if (prefs.preferOnline) {
    if (h.format === "online") add(25, "Online");
    else if (h.format === "hybrid") add(10, "Hybrid, can join online");
    else if (h.format === "in_person") add(-40, "In person only");
  }

  // Eligibility from the visitor's country.
  if (h.canadaEligible === "yes") add(15, `Open to ${prefs.country}`);
  else if (h.canadaEligible === "no") add(-100, `Not open to ${prefs.country}`);
  else add(-5, "Eligibility not confirmed yet");

  // Open-ended vs locked into a sponsor platform.
  if (prefs.avoidPlatformLockIn) {
    if (h.requiredPlatform || h.openEnded === "no") {
      add(-35, `Must build on ${h.requiredPlatform ?? "a sponsor platform"}`);
    } else if (h.openEnded === "yes") {
      add(15, "Open-ended, any stack");
    }
  }

  // Free-to-use stack.
  if (prefs.requireFreeStack) {
    if (h.freeStack === "no") add(-25, "Needs paid tools or credits");
    else if (h.freeStack === "yes") add(5, "Free stack");
  }

  // Bigger prizes rank higher, on a log scale so $100k doesn't swamp everything.
  if (h.prizeTotalUsd && h.prizeTotalUsd > 0) {
    const pts = Math.max(0, Math.min(30, 10 * Math.log10(h.prizeTotalUsd / 100)));
    add(pts * prefs.prizeWeight, `${formatUsd(h.prizeTotalUsd)} in prizes`);
  } else {
    add(-5, "No cash prize listed");
  }

  // Enough runway to actually build something.
  const left = daysLeft(h.deadlineAt, now);
  if (left !== undefined) {
    if (left < 0) add(-200, "Submissions closed");
    else if (left < prefs.minBuildDays) {
      add(-30, `Only ${Math.max(0, Math.floor(left))} days left to build`);
    } else if (left < prefs.minBuildDays * 2) add(5, `${Math.floor(left)} days to build`);
    else add(10, `${Math.floor(left)} days to build`);
  }

  // Learned taste from Supermemory.
  if (h.tasteBoost) add(h.tasteBoost, h.tasteReason ?? "Matches your past picks");

  const score = BASE + reasons.reduce((s, r) => s + r.points, 0);
  reasons.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return { score, reasons };
}

export function formatUsd(n: number) {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}k`;
  return `$${n}`;
}
