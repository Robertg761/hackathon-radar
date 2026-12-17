// Bookkeeping for the "+25" / "−40" note a card shows by its score ring when
// a preference change moves its score. Pure, so it is easy to unit test.
//
// A score can also move because a taste update landed (the card says so in
// violet, "+8 from your likes") or because the backend re-scored a listing.
// Neither is the visitor's preference change, so neither may show up here:
// only a step in which the preferences themselves changed starts a note, and
// points a taste update added in the same step are taken out again.
//
// Several changes in a row (a slider moved with the arrow keys commits each
// step) count as one burst: the note says how far the score is from where it
// was before the burst started, so it never piles up or flickers between
// partial amounts. The burst ends when the page clears it (`endBurst`).

export type ScoreInput = {
  /** The preferences the scores were computed with; undefined while loading. */
  prefsKey: string | undefined;
  /** When the last taste refresh landed; null if never, undefined if unknown. */
  tasteAt: number | null | undefined;
  /** What that refresh changed. */
  tasteChanges: { hackathonId: string; delta: number }[];
  /** Current score of every loaded hackathon, by id. */
  scores: ReadonlyMap<string, number>;
};

export type ScoreDeltaState = {
  prefsKey: string | undefined;
  tasteAt: number | null | undefined;
  scores: ReadonlyMap<string, number>;
  /** Scores before the current burst of preference changes; null outside one. */
  baseline: ReadonlyMap<string, number> | null;
  /** What to show: points each card's score moved in this burst. */
  deltas: ReadonlyMap<string, number>;
  /** Counts the preference changes seen, so the page can time each burst. */
  bursts: number;
};

const NONE: ReadonlyMap<string, number> = new Map();

export const NO_SCORE_DELTAS: ScoreDeltaState = {
  prefsKey: undefined,
  tasteAt: undefined,
  scores: NONE,
  baseline: null,
  deltas: NONE,
  bursts: 0,
};

/** The scoring-relevant preferences as one comparable string. */
export function prefsKey(
  p:
    | {
        country: string;
        preferOnline: boolean;
        avoidPlatformLockIn: boolean;
        requireFreeStack: boolean;
        minBuildDays: number;
        prizeWeight: number;
      }
    | undefined,
) {
  if (!p) return undefined;
  return [
    p.country,
    p.preferOnline,
    p.avoidPlatformLockIn,
    p.requireFreeStack,
    p.minBuildDays,
    p.prizeWeight,
  ].join("|");
}

/** Whether `step` would change anything, i.e. the inputs differ from `prev`. */
export function scoreInputChanged(prev: ScoreDeltaState, input: ScoreInput) {
  return (
    prev.scores !== input.scores ||
    prev.prefsKey !== input.prefsKey ||
    prev.tasteAt !== input.tasteAt
  );
}

/** Take in the latest scores and say which preference deltas to show now. */
export function stepScoreDeltas(
  prev: ScoreDeltaState,
  input: ScoreInput,
): ScoreDeltaState {
  const { prefsKey: key, tasteAt, scores } = input;
  const next = { prefsKey: key, tasteAt, scores };
  // Nothing to compare while either side is still loading.
  if (prev.prefsKey === undefined || key === undefined)
    return { ...next, baseline: null, deltas: NONE, bursts: prev.bursts };

  const prefsChanged = prev.prefsKey !== key;
  // A status that has only just loaded describes an old refresh, not a new one.
  const tasteLanded =
    prev.tasteAt !== undefined && tasteAt != null && prev.tasteAt !== tasteAt;
  let baseline = prev.baseline;
  if (prefsChanged && !baseline) baseline = prev.scores;
  if (!baseline)
    return { ...next, baseline: null, deltas: NONE, bursts: prev.bursts };

  // Taste points are not preference points: move the baseline with them.
  if (tasteLanded && input.tasteChanges.length) {
    const shifted = new Map(baseline);
    for (const c of input.tasteChanges) {
      const was = shifted.get(c.hackathonId);
      if (was !== undefined) shifted.set(c.hackathonId, was + c.delta);
    }
    baseline = shifted;
  }

  const deltas = new Map<string, number>();
  for (const [id, score] of scores) {
    const was = baseline.get(id);
    if (was === undefined) continue;
    const delta = Math.round(score - was);
    if (delta !== 0) deltas.set(id, delta);
  }
  return {
    ...next,
    baseline,
    deltas,
    bursts: prev.bursts + (prefsChanged ? 1 : 0),
  };
}

/** The notes have been shown long enough: the burst is over. */
export function endBurst(state: ScoreDeltaState): ScoreDeltaState {
  return state.baseline === null && state.deltas.size === 0
    ? state
    : { ...state, baseline: null, deltas: NONE };
}
