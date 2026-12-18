// Pure rules for what Radar has learned from a visitor's reactions. No Convex
// imports here, so they are easy to unit test.

export type ReactionKind = "like" | "dismiss" | "entered" | "clear";

/** One of a visitor's actions on a single hackathon, as stored in userActions. */
export type LoggedAction<Id extends string = string> = {
  id: Id;
  at: number;
  kind: ReactionKind;
  /** Set once the reaction was written to Supermemory. */
  memoryId?: string;
  /** Set once that memory was removed again. */
  forgottenAt?: number;
};

const sentiment = (kind: ReactionKind) =>
  kind === "dismiss" ? -1 : kind === "clear" ? 0 : 1;

/**
 * A visitor's latest action on a hackathon is their whole opinion of it: an
 * undo, or a like turned into a dismissal, replaces what they said before.
 * Given all their actions on one hackathon and the one being processed, say
 * which stored memories should now be removed.
 *
 * - `forget`: memories written for earlier actions that are still stored.
 * - `superseded`: a newer action exists, so this one's own memory should not
 *   stay either (the visitor undid it before Supermemory had answered).
 * - `changedMind`: the earlier memories said the opposite of this action (or
 *   this action clears them), so nudges that cite them no longer hold.
 */
export function supersededMemories<Id extends string>(
  actions: LoggedAction<Id>[],
  current: LoggedAction<Id>,
) {
  const earlier = actions.filter(
    (a) => a.id !== current.id && a.at <= current.at && a.memoryId && !a.forgottenAt,
  );
  return {
    forget: earlier.map((a) => ({ actionId: a.id, memoryId: a.memoryId! })),
    superseded: actions.some((a) => a.id !== current.id && a.at > current.at),
    changedMind: earlier.some((a) => sentiment(a.kind) !== sentiment(current.kind)),
  };
}

/**
 * Whether a taste reason ("Similar to one you dismissed: Foo Hack") rests on
 * one of the named hackathons, i.e. on a reaction the visitor has taken back.
 */
export function citesForgotten(reason: string, forgottenNames: string[]) {
  return forgottenNames.some((name) => name !== "" && reason.endsWith(`: ${name}`));
}

// ------------------------------------------------------------------ deltas

export type TasteNudge = { id: string; boost: number };
export type TasteChange<Id extends string = string> = { hackathonId: Id; delta: number };

/**
 * What a taste refresh changed: for every listing whose learned nudge is now
 * different, by how many points its score moved. Biggest moves first.
 */
export function tasteChanges<Id extends string>(
  before: { id: Id; boost: number }[],
  after: { id: Id; boost: number }[],
): TasteChange<Id>[] {
  const was = new Map(before.map((b) => [b.id, b.boost]));
  const now = new Map(after.map((a) => [a.id, a.boost]));
  const changes: TasteChange<Id>[] = [];
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    const delta = Math.round((now.get(id) ?? 0) - (was.get(id) ?? 0));
    if (delta !== 0) changes.push({ hackathonId: id, delta });
  }
  return changes.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

/** "+12" / "−8", with a real minus sign. */
export function signed(n: number) {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;
}

/**
 * The note on a card whose score just moved: "+12 from your likes". `reason`
 * is the card's current taste reason, if it still has one; it says which kind
 * of reaction the nudge comes from.
 */
export function tasteDeltaLabel(delta: number, reason?: string) {
  const points = signed(delta);
  if (delta > 0 && reason?.startsWith("Similar to one you entered")) {
    return `${points} from what you entered`;
  }
  if (delta > 0 && reason?.startsWith("Similar to")) return `${points} from your likes`;
  if (delta < 0 && reason?.startsWith("Similar to one you dismissed")) {
    return `${points} from your dismissals`;
  }
  // The nudge shrank or went away, e.g. after an undo.
  return `${points} as your taste changed`;
}

// ------------------------------------------------------------------- phase

/** A reaction still "learning" after this long has stalled; stop saying so. */
export const LEARNING_STALE_MS = 3 * 60 * 1000;
/** How long a finished update stays highlighted on the page. */
export const TASTE_FRESH_MS = 5 * 60 * 1000;

export type TasteStatus<Id extends string = string> = {
  pending: { hackathonId: Id; name: string; kind: ReactionKind; since: number } | null;
  refreshedAt: number | null;
  changes: TasteChange<Id>[];
  failedAt: number | null;
};

/**
 * What to tell the visitor about their taste right now:
 * - learning: a reaction is on its way through Supermemory; nothing has
 *   changed yet and the page must not claim it has.
 * - updated: the last refresh landed recently; `changes` says what moved.
 * - failed: the last reaction could not be learned.
 * - idle: nothing recent to report.
 */
export function tastePhase<Id extends string>(s: TasteStatus<Id>, now: number) {
  if (s.pending && now - s.pending.since < LEARNING_STALE_MS) {
    return { phase: "learning" as const, pending: s.pending };
  }
  const failedLast = s.failedAt !== null && s.failedAt >= (s.refreshedAt ?? 0);
  if (failedLast && now - s.failedAt! < TASTE_FRESH_MS) return { phase: "failed" as const };
  if (s.refreshedAt !== null && now - s.refreshedAt < TASTE_FRESH_MS) {
    return { phase: "updated" as const, changes: s.changes, at: s.refreshedAt };
  }
  return { phase: "idle" as const };
}

// -------------------------------------------------------------- coalescing

// A taste refresh costs a dozen Supermemory searches, so a burst of reactions
// should end in one refresh, not one each. The visitor's `pending` marker is
// always their newest reaction that is still on its way; these three rules
// say what each step of the pipeline does with it.

/** The marker, as far as coalescing cares. */
export type PendingRefresh<Id extends string = string> = {
  actionId: Id;
  since: number;
  /** An older reaction's refresh was skipped in favour of this one. */
  covers?: boolean;
};

/**
 * A refresh has come due for reaction `actionId`. If a different, newer
 * reaction is on its way, its refresh will read everything this one would
 * have, so this one is skipped and the newer one is marked as covering it.
 *
 * - A refresh for no particular reaction always runs.
 * - A marker older than LEARNING_STALE_MS has stalled: nothing is coming
 *   from it, so this refresh runs.
 */
export function claimRefresh<P extends PendingRefresh>(
  pending: P | null | undefined,
  actionId: string | undefined,
  now: number,
): { decision: "run" } | { decision: "skip"; pending: P } {
  if (!actionId || !pending || pending.actionId === actionId) return { decision: "run" };
  if (now - pending.since >= LEARNING_STALE_MS) return { decision: "run" };
  return { decision: "skip", pending: { ...pending, covers: true } };
}

/**
 * A new reaction replaces `previous` as the pending one. If refreshes were
 * already skipped in favour of `previous`, the new one inherits that debt.
 */
export function supersedePending<P extends PendingRefresh>(
  previous: PendingRefresh | null | undefined,
  next: P,
): P {
  return previous?.covers ? { ...next, covers: true } : next;
}

/**
 * Reaction `actionId` ended without a refresh of its own (nothing changed in
 * Supermemory, or it failed). Only the pending reaction can end the
 * "learning" state; and if older refreshes were skipped in its favour, one
 * refresh is still owed for them.
 */
export function settlePending(
  pending: PendingRefresh | null | undefined,
  actionId: string,
): { clear: boolean; refreshOwed: boolean } {
  if (!pending || pending.actionId !== actionId) return { clear: false, refreshOwed: false };
  return { clear: true, refreshOwed: pending.covers === true };
}
