"use client";

import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type AnimationEvent,
} from "react";

/** Current time, re-rendered every `ms` so countdowns tick. */
export function useNow(ms = 1000) {
  // Starts at 0 so the server prerender never bakes in a timestamp.
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, ms);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [ms]);
  return now;
}

export function countdown(deadlineAt: number | undefined, now: number) {
  if (deadlineAt === undefined)
    return { text: "Deadline unknown", tone: "muted" as const };
  if (now === 0) return { text: "", tone: "muted" as const };
  const ms = deadlineAt - now;
  if (ms <= 0) return { text: "Closed", tone: "bad" as const };
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const text = d > 0 ? `${d}d ${h}h ${m}m left` : `${h}h ${m}m ${s}s left`;
  return {
    text,
    tone:
      d >= 7
        ? ("good" as const)
        : d >= 3
          ? ("warn" as const)
          : ("bad" as const),
  };
}

export function timeAgo(t: number, now: number) {
  if (now === 0) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function shortDate(t: number | undefined) {
  if (t === undefined) return undefined;
  return new Date(t).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

// Flags remembered in this browser ("has seen the intro"). If storage is
// unavailable they still hold for the rest of the visit.
const flagListeners = new Set<() => void>();
const flagsThisVisit = new Set<string>();
const subscribeFlags = (l: () => void) => {
  flagListeners.add(l);
  return () => {
    flagListeners.delete(l);
  };
};
function readFlag(key: string) {
  if (flagsThisVisit.has(key)) return true;
  try {
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

/**
 * A yes/no remembered per browser in localStorage: `[value, set]`. The value
 * is `undefined` in the server prerender and during hydration (the answer is
 * not known there), then true or false.
 */
export function useStoredFlag(key: string) {
  const value = useSyncExternalStore(
    subscribeFlags,
    () => readFlag(key),
    () => undefined,
  );
  const set = useCallback(() => {
    flagsThisVisit.add(key);
    try {
      localStorage.setItem(key, "1");
    } catch {
      // Private mode or storage full: remembered for this visit only.
    }
    flagListeners.forEach((l) => l());
  }, [key]);
  return [value, set] as const;
}

/**
 * A CSS entrance animation that plays once. The browser replays a CSS
 * animation whenever its element is moved in the DOM, which is what a
 * reorder of the card list does; so the class is dropped as soon as the
 * animation has ended. Spread the result onto the element.
 */
export function useEntrance(className: string) {
  const [done, setDone] = useState(false);
  return {
    entering: !done,
    className: done ? "" : className,
    onAnimationEnd: (e: AnimationEvent) => {
      // Animations of things inside the element bubble up here too.
      if (e.target === e.currentTarget) setDone(true);
    },
  };
}
