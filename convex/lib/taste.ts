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
