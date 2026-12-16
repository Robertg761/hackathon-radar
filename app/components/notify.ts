"use client";

import { useEffect, useRef, useState } from "react";

const KEY = "hackathon-radar-notify";

/** Opt-in browser notifications for new great fits while the tab is open. */
export function useGreatFitNotifications(
  rows: { _id: string; name: string; score: number }[] | undefined,
  newIds: Set<string>,
) {
  const [enabled, setEnabled] = useState(false);
  const [supported, setSupported] = useState(false);
  const notified = useRef<Set<string> | null>(null);

  useEffect(() => {
    if ("Notification" in window) queueMicrotask(() => setSupported(true));
    if (
      localStorage.getItem(KEY) === "1" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      queueMicrotask(() => setEnabled(true));
    }
  }, []);

  useEffect(() => {
    if (!rows) return;
    // Don't announce what was already on screen when the page opened.
    if (notified.current === null) {
      notified.current = new Set(rows.map((r) => r._id));
      return;
    }
    for (const r of rows) {
      if (notified.current.has(r._id)) continue;
      notified.current.add(r._id);
      if (enabled && newIds.has(r._id) && r.score >= 110) {
        new Notification("New great fit on Hackathon Radar", {
          body: r.name,
          tag: r._id,
        });
      }
    }
  }, [rows, newIds, enabled]);

  return {
    supported,
    enabled,
    async toggle() {
      if (enabled) {
        localStorage.removeItem(KEY);
        setEnabled(false);
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm === "granted") {
        localStorage.setItem(KEY, "1");
        setEnabled(true);
      }
    },
  };
}
