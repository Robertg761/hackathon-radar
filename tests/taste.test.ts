import { describe, expect, it } from "vitest";
import {
  LEARNING_STALE_MS,
  TASTE_FRESH_MS,
  citesForgotten,
  signed,
  supersededMemories,
  tasteChanges,
  tasteDeltaLabel,
  tastePhase,
  type LoggedAction,
} from "../convex/lib/taste";

const a = (id: string, at: number, kind: LoggedAction["kind"], rest: Partial<LoggedAction> = {}) => ({
  id,
  at,
  kind,
  ...rest,
});

describe("supersededMemories (undo un-teaches)", () => {
  it("forgets the dismissal when the visitor undoes it", () => {
    const dismiss = a("a1", 1, "dismiss", { memoryId: "m1" });
    const undo = a("a2", 2, "clear");
    expect(supersededMemories([undo, dismiss], undo)).toEqual({
      forget: [{ actionId: "a1", memoryId: "m1" }],
      superseded: false,
      changedMind: true,
    });
  });

  it("replaces a like with a dismissal instead of keeping both", () => {
    const like = a("a1", 1, "like", { memoryId: "m1" });
    const dismiss = a("a2", 2, "dismiss");
    const r = supersededMemories([like, dismiss], dismiss);
    expect(r.forget).toEqual([{ actionId: "a1", memoryId: "m1" }]);
    expect(r.changedMind).toBe(true);
  });

  it("does not call a like turned into 'entered' a change of mind", () => {
    const like = a("a1", 1, "like", { memoryId: "m1" });
    const entered = a("a2", 2, "entered");
    expect(supersededMemories([like, entered], entered).changedMind).toBe(false);
  });

  it("skips memories that were never stored or are already forgotten", () => {
    const actions = [
      a("a1", 1, "like", { memoryId: "m1", forgottenAt: 5 }),
      a("a2", 2, "dismiss"), // Supermemory was down: no memoryId
      a("a3", 3, "clear"),
    ];
    expect(supersededMemories(actions, actions[2]).forget).toEqual([]);
  });

  it("flags a reaction that was undone before it finished saving", () => {
    const like = a("a1", 1, "like");
    const undo = a("a2", 2, "clear");
    expect(supersededMemories([undo, like], like).superseded).toBe(true);
    expect(supersededMemories([undo, like], undo).superseded).toBe(false);
  });

  it("never asks to forget a newer action's memory", () => {
    const first = a("a1", 1, "like", { memoryId: "m1" });
    const second = a("a2", 2, "dismiss", { memoryId: "m2" });
    expect(supersededMemories([second, first], first).forget).toEqual([]);
  });
});

describe("citesForgotten", () => {
  it("matches a nudge that rests on a reaction the visitor took back", () => {
    expect(citesForgotten("Similar to one you dismissed: Foo Hack", ["Foo Hack"])).toBe(true);
    expect(citesForgotten("Similar to one you liked: Foo Hack 2", ["Foo Hack"])).toBe(false);
    expect(citesForgotten("Similar to one you liked", ["Foo Hack"])).toBe(false);
    expect(citesForgotten("Similar to one you liked: ", [""])).toBe(false);
  });
});

describe("tasteChanges", () => {
  it("reports which listings moved and by how much, biggest first", () => {
    const before = [
      { id: "a", boost: 4 },
      { id: "b", boost: -8 },
      { id: "c", boost: 6 },
    ];
    const after = [
      { id: "a", boost: 16 },
      { id: "c", boost: 6 },
      { id: "d", boost: -5 },
    ];
    expect(tasteChanges(before, after)).toEqual([
      { hackathonId: "a", delta: 12 },
      { hackathonId: "b", delta: 8 }, // nudge removed
      { hackathonId: "d", delta: -5 }, // new nudge
    ]);
  });

  it("reports nothing when a refresh changes nothing", () => {
    const same = [{ id: "a", boost: 4 }];
    expect(tasteChanges(same, same)).toEqual([]);
    expect(tasteChanges([], [])).toEqual([]);
  });
});

describe("tasteDeltaLabel", () => {
  it("says where the points came from", () => {
    expect(tasteDeltaLabel(12, "Similar to one you liked: Foo")).toBe("+12 from your likes");
    expect(tasteDeltaLabel(5, "Similar to one you entered: Foo")).toBe("+5 from what you entered");
    expect(tasteDeltaLabel(-8, "Similar to one you dismissed: Foo")).toBe("−8 from your dismissals");
  });

  it("does not credit a like for points that came back after an undo", () => {
    expect(tasteDeltaLabel(8, undefined)).toBe("+8 as your taste changed");
    expect(tasteDeltaLabel(-6, "Similar to one you liked: Foo")).toBe("−6 as your taste changed");
    expect(signed(0)).toBe("0");
  });
});

describe("tastePhase", () => {
  const NOW = Date.UTC(2026, 11, 16, 12);
  const idle = { pending: null, refreshedAt: null, changes: [], failedAt: null };
  const pending = { hackathonId: "h1", name: "Foo Hack", kind: "like" as const, since: NOW - 5_000 };

  it("is 'learning' from the reaction until its refresh lands, never 'updated'", () => {
    const s = { ...idle, pending, refreshedAt: NOW - 60_000, changes: [{ hackathonId: "x", delta: 3 }] };
    expect(tastePhase(s, NOW)).toEqual({ phase: "learning", pending });
  });

  it("shows what moved once the refresh has landed, for a while", () => {
    const changes = [{ hackathonId: "x", delta: 12 }];
    const s = { ...idle, refreshedAt: NOW - 30_000, changes };
    expect(tastePhase(s, NOW)).toEqual({ phase: "updated", changes, at: NOW - 30_000 });
    expect(tastePhase(s, NOW + TASTE_FRESH_MS).phase).toBe("idle");
  });

  it("gives up on a reaction that never came back instead of spinning forever", () => {
    const s = { ...idle, pending: { ...pending, since: NOW - LEARNING_STALE_MS } };
    expect(tastePhase(s, NOW).phase).toBe("idle");
  });

  it("reports a reaction that could not be learned", () => {
    expect(tastePhase({ ...idle, failedAt: NOW - 1000, refreshedAt: NOW - 90_000 }, NOW).phase).toBe("failed");
    // A later successful refresh supersedes the failure.
    expect(tastePhase({ ...idle, failedAt: NOW - 90_000, refreshedAt: NOW - 1000 }, NOW).phase).toBe("updated");
  });
});
