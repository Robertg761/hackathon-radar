"use client";

import { useQueries, type RequestForQueries } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useMemo, useState } from "react";
import { api } from "@/convex/_generated/api";
import { signed, tastePhase, type ReactionKind } from "@/convex/lib/taste";
import { XIcon } from "./icons";
import { useVisitorId } from "./visitor";

// Makes the Supermemory loop visible. A reaction is stored at once, but its
// effect on the ranking arrives some seconds later, when Supermemory has
// indexed it. In between the page says so ("learning"), and claims nothing
// else; when the new scores land it shows which matches moved and by how
// much. All of it comes from the reactive `taste.status` query.

type Status = FunctionReturnType<typeof api.taste.status>;

/**
 * This visitor's learning status, and what to say about it right now.
 * `unavailable` means the backend has no such query: a preview build talks
 * to the production backend, which may be a version behind. `useQueries`
 * hands that back as a value where `useQuery` would throw, so the page
 * carries on without the live taste state instead of failing.
 */
export function useTaste(now: number) {
  const visitorId = useVisitorId();
  const queries = useMemo(
    (): RequestForQueries =>
      visitorId
        ? { taste: { query: api.taste.status, args: { visitorId } } }
        : {},
    [visitorId],
  );
  const result: Status | Error | undefined = useQueries(queries).taste;
  const unavailable = result instanceof Error;
  const status = unavailable ? undefined : result;
  const phase = useMemo(
    () => (status?.ready && now ? tastePhase(status, now) : undefined),
    [status, now],
  );
  return { status, phase, unavailable };
}

export type TastePhase = NonNullable<ReturnType<typeof useTaste>["phase"]>;

/** What Radar says the moment after a reaction, before anything has changed. */
export const NOTED: Record<ReactionKind, (name: string) => string> = {
  like: (name) => `Noted your like of ${name}.`,
  entered: (name) => `Noted that you entered ${name}.`,
  dismiss: (name) => `Noted your dismissal of ${name}.`,
  clear: (name) => `Forgetting your reaction to ${name}.`,
};

/** A no-change result is only worth a line for a short while. */
const NO_CHANGE_MS = 60_000;
/** Movers named in the strip; the rest are counted. */
const MAX_MOVERS = 3;

export const moved = (n: number) =>
  `${n} ${n === 1 ? "match" : "matches"} moved`;

/**
 * The strip above the cards: "learning" while a reaction is on its way
 * through Supermemory, then which matches moved once the scores have landed.
 */
export function TasteStrip({
  phase,
  now,
  names,
  onLocate,
}: {
  phase: TastePhase | undefined;
  now: number;
  /** Names of the hackathons currently loaded, by id. */
  names: Map<string, string>;
  onLocate: (id: string) => void;
}) {
  // Closing the strip hides that one update; the next one shows again.
  const [closedAt, setClosedAt] = useState<number | null>(null);
  if (!phase || phase.phase === "idle") return null;

  if (phase.phase === "learning") {
    const { kind, name } = phase.pending;
    return (
      <Strip live>
        <span className="min-w-0">
          <strong className="font-medium text-violet-200">
            {NOTED[kind](name)}
          </strong>{" "}
          <span className="text-zinc-300">
            {kind === "clear"
              ? "Scores it had nudged settle in a few seconds."
              : "Radar is learning from it. Similar hackathons re-score here on their own, usually within a minute."}
          </span>
        </span>
      </Strip>
    );
  }

  if (phase.phase === "failed")
    return (
      <Strip>
        <span className="text-zinc-300">
          Supermemory couldn&apos;t be reached, so your last reaction isn&apos;t
          shaping the ranking yet. It is still saved.
        </span>
      </Strip>
    );

  if (closedAt === phase.at) return null;
  const movers = phase.changes.filter((c) => names.has(c.hackathonId));
  if (phase.changes.length === 0) {
    if (now - phase.at > NO_CHANGE_MS) return null;
    return (
      <Strip>
        <span className="text-zinc-300">
          <strong className="font-medium text-violet-200">
            Taste checked.
          </strong>{" "}
          No scores moved this time.
        </span>
      </Strip>
    );
  }
  return (
    <Strip onClose={() => setClosedAt(phase.at)}>
      <strong className="shrink-0 font-medium whitespace-nowrap text-violet-200">
        Taste updated · {moved(phase.changes.length)}
      </strong>
      <span className="flex min-w-0 flex-wrap gap-1.5">
        {movers.slice(0, MAX_MOVERS).map((c) => (
          <button
            key={c.hackathonId}
            type="button"
            onClick={() => onLocate(c.hackathonId)}
            title={`Show ${names.get(c.hackathonId)}`}
            className="flex max-w-full items-center gap-1.5 rounded-md border border-violet-300/30 px-2 py-1 text-xs text-zinc-100 transition hover:border-violet-300/70 hover:bg-violet-300/10"
          >
            <span className="truncate">{names.get(c.hackathonId)}</span>
            <span
              className={`shrink-0 font-mono ${c.delta > 0 ? "text-signal" : "text-coral"}`}
            >
              {signed(c.delta)}
            </span>
          </button>
        ))}
        {movers.length > MAX_MOVERS && (
          <span className="self-center text-xs text-mute">
            +{movers.length - MAX_MOVERS} more
          </span>
        )}
      </span>
    </Strip>
  );
}

function Strip({
  children,
  live,
  onClose,
}: {
  children: React.ReactNode;
  /** Work is in progress: the marker pulses. */
  live?: boolean;
  onClose?: () => void;
}) {
  return (
    <div
      role="status"
      className="reveal mb-4 flex items-start gap-2.5 rounded-md border border-violet-300/30 bg-violet-400/[0.07] py-2.5 pr-2 pl-4 text-sm"
    >
      <span className="relative mt-[5px] flex h-2.5 w-2.5 shrink-0">
        {live && (
          <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-violet-300" />
        )}
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-violet-300" />
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 pr-2">
        {children}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide this update"
          className="-my-1 grid h-8 w-8 shrink-0 place-items-center rounded-md text-mute transition hover:bg-white/5 hover:text-zinc-50"
        >
          <XIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
