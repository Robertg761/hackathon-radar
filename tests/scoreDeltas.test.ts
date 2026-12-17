import { describe, expect, it } from "vitest";
import {
  NO_SCORE_DELTAS,
  endBurst,
  prefsKey,
  scoreInputChanged,
  stepScoreDeltas,
  type ScoreDeltaState,
  type ScoreInput,
} from "../lib/scoreDeltas";

const scores = (o: Record<string, number>) => new Map(Object.entries(o));
const input = (
  key: string | undefined,
  s: Record<string, number>,
  taste: Partial<Pick<ScoreInput, "tasteAt" | "tasteChanges">> = {},
): ScoreInput => ({
  prefsKey: key,
  tasteAt: "tasteAt" in taste ? taste.tasteAt : null,
  tasteChanges: taste.tasteChanges ?? [],
  scores: scores(s),
});
const run = (...inputs: ScoreInput[]) =>
  inputs.reduce<ScoreDeltaState>((state, i) => stepScoreDeltas(state, i), NO_SCORE_DELTAS);
const shown = (s: ScoreDeltaState) => Object.fromEntries(s.deltas);

describe("stepScoreDeltas (the +25 / −40 by the score ring)", () => {
  it("shows nothing on first load", () => {
    expect(shown(run(input(undefined, {}), input("a", { x: 100, y: 80 })))).toEqual({});
  });

  it("shows how far a preference change moved each score, and only the ones that moved", () => {
    const s = run(input("a", { x: 100, y: 80, z: 60 }), input("b", { x: 125, y: 40, z: 60 }));
    expect(shown(s)).toEqual({ x: 25, y: -40 });
    expect(s.bursts).toBe(1);
  });

  it("does not credit a preference change for a taste update's points", () => {
    const s = run(
      input("a", { x: 100, y: 80 }),
      input("a", { x: 108, y: 80 }, { tasteAt: 5, tasteChanges: [{ hackathonId: "x", delta: 8 }] }),
    );
    expect(shown(s)).toEqual({});
    expect(s.bursts).toBe(0);
  });

  it("does not show a re-score nobody asked for (a scan, a deadline passing)", () => {
    expect(shown(run(input("a", { x: 100 }), input("a", { x: 97 })))).toEqual({});
  });

  it("separates the two when a preference change and a taste update land together", () => {
    const s = run(
      input("a", { x: 100, y: 80 }),
      input("b", { x: 133, y: 80 }, { tasteAt: 5, tasteChanges: [{ hackathonId: "x", delta: 8 }] }),
    );
    expect(shown(s)).toEqual({ x: 25 });
  });

  it("keeps a taste update that lands mid-burst out of the preference delta", () => {
    const s = run(
      input("a", { x: 100, y: 80 }),
      input("b", { x: 125, y: 80 }),
      input("b", { x: 119, y: 92 }, {
        tasteAt: 9,
        tasteChanges: [
          { hackathonId: "x", delta: -6 },
          { hackathonId: "y", delta: 12 },
        ],
      }),
    );
    expect(shown(s)).toEqual({ x: 25 });
  });

  it("adds up a run of changes instead of piling notes up (a slider stepped three times)", () => {
    const s = run(
      input("days5", { x: 100, y: 80 }),
      input("days6", { x: 95, y: 80 }),
      input("days7", { x: 90, y: 70 }),
      input("days8", { x: 60, y: 70 }),
    );
    expect(shown(s)).toEqual({ x: -40, y: -10 });
    expect(s.bursts).toBe(3);
  });

  it("drops the note when a setting is switched straight back", () => {
    const s = run(input("a", { x: 100 }), input("b", { x: 125 }), input("a", { x: 100 }));
    expect(shown(s)).toEqual({});
  });

  it("starts from the new scores once a burst has ended", () => {
    const first = run(input("a", { x: 100 }), input("b", { x: 125 }));
    const second = stepScoreDeltas(endBurst(first), input("c", { x: 110 }));
    expect(shown(endBurst(first))).toEqual({});
    expect(shown(second)).toEqual({ x: -15 });
  });

  it("ignores cards that enter or leave the list during the change", () => {
    const s = run(input("a", { x: 100, gone: 50 }), input("b", { x: 110, fresh: 70 }));
    expect(shown(s)).toEqual({ x: 10 });
  });

  it("keeps showing the same deltas while other things re-render the list", () => {
    const s = run(input("a", { x: 100 }), input("b", { x: 125 }), input("b", { x: 125, arrival: 90 }));
    expect(shown(s)).toEqual({ x: 25 });
    expect(s.bursts).toBe(1);
  });

  it("treats a taste status that only just loaded as nothing new", () => {
    const old = { tasteAt: 5, tasteChanges: [{ hackathonId: "x", delta: 8 }] };
    const s = run(
      input("a", { x: 100 }, { tasteAt: undefined }),
      input("b", { x: 125 }, { tasteAt: undefined }),
      input("b", { x: 125 }, old),
    );
    expect(shown(s)).toEqual({ x: 25 });
  });
});

describe("scoreInputChanged / endBurst / prefsKey", () => {
  it("only steps when an input is actually different", () => {
    const i = input("a", { x: 1 });
    const s = stepScoreDeltas(NO_SCORE_DELTAS, i);
    expect(scoreInputChanged(s, i)).toBe(false);
    expect(scoreInputChanged(s, { ...i, prefsKey: "b" })).toBe(true);
    expect(scoreInputChanged(s, { ...i, tasteAt: 3 })).toBe(true);
    expect(scoreInputChanged(s, { ...i, scores: scores({ x: 1 }) })).toBe(true);
  });

  it("leaves an idle state untouched when a burst ends", () => {
    const idle = run(input("a", { x: 1 }));
    expect(endBurst(idle)).toBe(idle);
  });

  it("changes when any scoring preference changes, and not otherwise", () => {
    const p = {
      country: "Canada",
      preferOnline: true,
      avoidPlatformLockIn: true,
      requireFreeStack: true,
      minBuildDays: 5,
      prizeWeight: 1,
    };
    expect(prefsKey(undefined)).toBeUndefined();
    expect(prefsKey({ ...p })).toBe(prefsKey(p));
    expect(prefsKey({ ...p, prizeWeight: 1.25 })).not.toBe(prefsKey(p));
    expect(prefsKey({ ...p, country: "Brazil" })).not.toBe(prefsKey(p));
    expect(prefsKey({ ...p, saved: true } as typeof p)).toBe(prefsKey(p));
  });
});
