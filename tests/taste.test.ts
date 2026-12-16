import { describe, expect, it } from "vitest";
import { citesForgotten, supersededMemories, type LoggedAction } from "../convex/lib/taste";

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
