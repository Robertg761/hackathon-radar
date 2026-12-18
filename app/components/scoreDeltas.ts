"use client";

import { useEffect, useMemo, useState } from "react";
import {
  NO_SCORE_DELTAS,
  endBurst,
  prefsKey,
  scoreInputChanged,
  stepScoreDeltas,
} from "@/lib/scoreDeltas";
import type { useTaste } from "./Taste";

/** How long a card shows what a preference change did to its score. */
const SHOW_MS = 4500;

type Scored = { _id: string; score: number };

/**
 * Points each card's score moved because the visitor just changed a
 * preference, by hackathon id, for a few seconds after the change. Moves
 * that come from a taste update are not in here; the card shows those in
 * violet (see lib/scoreDeltas.ts for the bookkeeping).
 */
export function useScoreDeltas(
  matches: Scored[] | undefined,
  other: Scored[] | undefined,
  prefs: Parameters<typeof prefsKey>[0],
  taste: ReturnType<typeof useTaste>,
) {
  const scores = useMemo(() => {
    const m = new Map<string, number>();
    for (const list of [matches, other])
      for (const h of list ?? []) m.set(h._id, h.score);
    return m;
  }, [matches, other]);
  const input = {
    prefsKey: prefsKey(prefs),
    tasteAt: taste.status?.refreshedAt,
    tasteChanges: taste.status?.changes ?? [],
    scores,
  };
  // Stepped while rendering, so a card never paints its new score without
  // the note that explains it.
  const [state, setState] = useState(NO_SCORE_DELTAS);
  let current = state;
  if (scoreInputChanged(state, input)) {
    current = stepScoreDeltas(state, input);
    setState(current);
  }
  // Each further change restarts the clock; the burst ends when it runs out.
  const { bursts } = current;
  useEffect(() => {
    if (!bursts) return;
    const t = setTimeout(() => setState(endBurst), SHOW_MS);
    return () => clearTimeout(t);
  }, [bursts]);
  return current.deltas;
}
