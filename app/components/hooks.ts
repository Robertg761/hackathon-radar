"use client";

import { useEffect, useState } from "react";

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
