import { describe, expect, it } from "vitest";
import {
  LEARNING_STALE_MS,
  TASTE_FRESH_MS,
  citesForgotten,
  claimRefresh,
  settlePending,
  signed,
  supersedePending,
  supersededMemories,
  tasteChanges,
  tasteDeltaLabel,
  tastePhase,
  type LoggedAction,
  type PendingRefresh,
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

describe("coalescing taste refreshes (a burst of reactions ends in one refresh)", () => {
  const T = Date.UTC(2026, 11, 17, 12);
  const pending = (actionId: string, since: number, covers?: boolean): PendingRefresh =>
    covers ? { actionId, since, covers } : { actionId, since };

  it("runs the refresh of the newest reaction", () => {
    expect(claimRefresh(pending("a3", T), "a3", T + 8_000)).toEqual({ decision: "run" });
  });

  it("skips an older reaction's refresh while a newer one is on its way, and marks the newer one as covering it", () => {
    expect(claimRefresh(pending("a3", T + 4_000), "a1", T + 8_000)).toEqual({
      decision: "skip",
      pending: { actionId: "a3", since: T + 4_000, covers: true },
    });
  });

  it("runs when nothing is pending: the newer reaction already landed or settled", () => {
    expect(claimRefresh(null, "a1", T).decision).toBe("run");
    expect(claimRefresh(undefined, "a1", T).decision).toBe("run");
  });

  it("always runs a refresh that is for no particular reaction", () => {
    expect(claimRefresh(pending("a3", T), undefined, T).decision).toBe("run");
  });

  it("does not wait on a newer reaction that has stalled", () => {
    const stalled = pending("a3", T);
    expect(claimRefresh(stalled, "a1", T + LEARNING_STALE_MS - 1).decision).toBe("skip");
    expect(claimRefresh(stalled, "a1", T + LEARNING_STALE_MS).decision).toBe("run");
  });

  it("hands the debt on when yet another reaction arrives", () => {
    expect(supersedePending(pending("a2", T, true), pending("a3", T + 1))).toEqual(
      pending("a3", T + 1, true),
    );
    expect(supersedePending(pending("a2", T), pending("a3", T + 1))).toEqual(pending("a3", T + 1));
    expect(supersedePending(null, pending("a1", T))).toEqual(pending("a1", T));
  });

  it("owes one refresh when the covering reaction ends without its own", () => {
    expect(settlePending(pending("a3", T, true), "a3")).toEqual({ clear: true, refreshOwed: true });
    expect(settlePending(pending("a3", T), "a3")).toEqual({ clear: true, refreshOwed: false });
  });

  it("lets only the pending reaction end the learning state", () => {
    expect(settlePending(pending("a3", T, true), "a1")).toEqual({ clear: false, refreshOwed: false });
    expect(settlePending(null, "a1")).toEqual({ clear: false, refreshOwed: false });
  });

  // The whole pipeline in miniature: `act` notes each reaction, each
  // reaction's refresh comes due in order, and a landed refresh clears the
  // marker of the reaction it was for (recordRefresh in convex/taste.ts).
  function burst(ids: string[], outcome: (id: string) => "refresh" | "settle" = () => "refresh") {
    let marker: PendingRefresh | null = null;
    let refreshes = 0;
    const due = (id: string | undefined, at: number) => {
      const claim = claimRefresh(marker, id, at);
      if (claim.decision === "skip") {
        marker = claim.pending;
        return;
      }
      refreshes++;
      if (!marker || !id || marker.actionId === id) marker = null;
    };
    ids.forEach((id, i) => {
      marker = supersedePending(marker, { actionId: id, since: T + i * 1_000 });
    });
    ids.forEach((id, i) => {
      const at = T + 8_000 + i * 1_000;
      if (outcome(id) === "refresh") return due(id, at);
      const { clear, refreshOwed } = settlePending(marker, id);
      if (clear) marker = null;
      if (refreshOwed) due(id, at + 10_000);
    });
    return { refreshes, learning: marker !== null };
  }

  it("three quick likes end in one refresh, and the learning state ends", () => {
    expect(burst(["a1", "a2", "a3"])).toEqual({ refreshes: 1, learning: false });
  });

  it("a single reaction still gets its refresh", () => {
    expect(burst(["a1"])).toEqual({ refreshes: 1, learning: false });
  });

  it("still refreshes for the earlier likes when the last reaction fails", () => {
    const last = (id: string) => (id === "a3" ? "settle" : "refresh");
    expect(burst(["a1", "a2", "a3"], last)).toEqual({ refreshes: 1, learning: false });
  });

  it("does not refresh at all when the only reaction has nothing to learn", () => {
    expect(burst(["a1"], () => "settle")).toEqual({ refreshes: 0, learning: false });
  });
});
