"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/convex/_generated/api";
import {
  PICK_GOAL,
  offerFacts,
  pickerDecision,
  pickerOffers,
} from "@/lib/picker";
import { useStoredFlag } from "./hooks";
import { HeartIcon, XIcon } from "./icons";
import type { useTaste } from "./Taste";
import { useToast } from "./Toasts";
import { useVisitorId } from "./visitor";

// A first-time visitor sees a ranked list, and "it learns your taste" only
// becomes real if they happen to press a heart. This prompt asks for it: pick
// three hackathons you would actually enter, from a varied handful of your
// matches. Each pick is an ordinary like (the same mutation as the heart), so
// it lands under Liked and teaches Radar through Supermemory, nothing more.
// Finished or skipped, it never comes back in this browser.

const KEY = "hackathon-radar-picker-done";

type Row = FunctionReturnType<typeof api.hackathons.list>[number];
type Taste = ReturnType<typeof useTaste>;

/**
 * The prompt's state for this visit. `holding` is true while the prompt is
 * on screen, or might still be: the "How it works" strip waits for it.
 */
export function usePicker({
  matches,
  taste,
  now,
}: {
  matches: Row[] | undefined;
  taste: Taste;
  now: number;
}) {
  const visitorId = useVisitorId();
  const act = useMutation(api.hackathons.act);
  const toast = useToast();
  const [settled, settle] = useStoredFlag(KEY);
  // What was offered, fixed for the visit: the list re-ranks as picks land,
  // and the tiles must not reshuffle under the visitor's finger.
  const [offered, setOffered] = useState<{
    ids: string[];
    /** The taste refresh before any pick, to tell a later one apart. */
    refreshedAt: number | null;
  } | null>(null);
  const [finished, setFinished] = useState(false);
  const [closed, setClosed] = useState(false);
  // Picks whose mutation is in flight show at once.
  const [inFlight, setInFlight] = useState<ReadonlyMap<string, boolean>>(
    new Map(),
  );

  const status = taste.status;
  const undecided = offered === null && settled === false;
  // Deadlines only need hour precision; `now` ticks every second.
  const hourNow = Math.floor(now / 3_600_000) * 3_600_000;
  const offers = useMemo(
    () =>
      undecided && matches && hourNow
        ? pickerOffers(matches, hourNow)
        : undefined,
    [undecided, matches, hourNow],
  );
  const decision = offered
    ? "offer"
    : settled === undefined
      ? "wait"
      : pickerDecision({
          settled,
          learning: taste.unavailable ? false : status?.ready,
          reactions: status
            ? status.reactions.liked +
              status.reactions.entered +
              status.reactions.dismissed
            : undefined,
          offers: offers?.length,
        });
  // Decided once per visit: after the first pick the visitor is no longer
  // "first-time", but the prompt they are in the middle of stays.
  if (!offered && decision === "offer" && offers && status) {
    setOffered({
      ids: offers.map((h) => h._id),
      refreshedAt: status.refreshedAt,
    });
  }

  const rows = useMemo(() => {
    if (!offered || !matches) return [];
    const byId = new Map(matches.map((h) => [h._id as string, h]));
    return offered.ids.flatMap((id) => byId.get(id) ?? []);
  }, [offered, matches]);
  const picked = rows.filter((h) => h.myStatus === "liked").length;
  if (offered && !finished && picked >= PICK_GOAL) setFinished(true);
  useEffect(() => {
    if (finished) settle();
  }, [finished, settle]);

  const toggle = async (h: Row) => {
    if (!visitorId || inFlight.has(h._id)) return;
    const on = h.myStatus !== "liked";
    setInFlight((m) => new Map(m).set(h._id, on));
    try {
      await act({ visitorId, id: h._id, kind: on ? "like" : "clear" });
    } catch {
      toast({
        key: `act-${h._id}`,
        tone: "coral",
        label: "Couldn't save that",
        text: "Check your connection and try again.",
      });
    } finally {
      setInFlight((m) => {
        const next = new Map(m);
        next.delete(h._id);
        return next;
      });
    }
  };

  const showing = offered !== null && !closed;
  return {
    holding: decision === "wait" || showing,
    view: showing
      ? {
          rows,
          picked,
          finished,
          isPicked: (h: Row) => inFlight.get(h._id) ?? h.myStatus === "liked",
          toggle,
          /** One click, for good. */
          skip: () => {
            settle();
            setClosed(true);
          },
          close: () => setClosed(true),
          /** A taste refresh has landed since the prompt appeared. */
          refreshed:
            status !== undefined && status.refreshedAt !== offered.refreshedAt,
        }
      : null,
  };
}

const VIOLET = "rgba(196, 181, 253, 0.6)";

export function Picker({
  picker,
  taste,
  now,
  names,
  onLocate,
}: {
  picker: ReturnType<typeof usePicker>;
  taste: Taste;
  now: number;
  /** Names of the hackathons currently loaded, by id. */
  names: Map<string, string>;
  onLocate: (id: string) => void;
}) {
  const v = picker.view;
  if (!v) return null;
  return (
    <section
      id="picker"
      aria-labelledby="picker-title"
      className="card-in brackets mb-8 scroll-mt-4 rounded-md border border-violet-300/25 bg-panel/70 p-4 sm:p-6"
      style={{ ["--bracket" as string]: VIOLET }}
    >
      {v.finished ? (
        <Learning view={v} taste={taste} names={names} onLocate={onLocate} />
      ) : (
        <>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <p className="hud text-violet-300">Teach your radar</p>
              <h2
                id="picker-title"
                className="mt-2 font-display text-lg leading-tight font-bold tracking-tight text-balance text-zinc-50 sm:text-xl"
              >
                Pick {PICK_GOAL} you&apos;d actually enter
              </h2>
            </div>
            <button
              type="button"
              onClick={v.skip}
              className="btn btn-quiet btn-sm hud -mt-1 -mr-1 shrink-0"
            >
              Skip
            </button>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-pretty text-mute">
            Each pick is saved as a like and teaches Radar your taste, so
            similar hackathons rank higher. That is all it does.
          </p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {v.rows.map((h) => {
              const on = v.isPicked(h);
              return (
                <li key={h._id} className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => void v.toggle(h)}
                    className={`group/pick flex w-full items-center gap-3 rounded-md border py-2 pr-3 pl-2 text-left transition-colors ${
                      on
                        ? "border-signal/60 bg-signal/[0.09]"
                        : "border-edge bg-ink/40 hover:border-signal/55 hover:bg-white/[0.03]"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-md border transition-colors ${
                        on
                          ? "pop border-signal/60 bg-signal/[0.12] text-signal shadow-[0_0_12px_-2px_rgba(92,255,176,0.6)]"
                          : "border-edge text-zinc-300 group-hover/pick:text-signal"
                      }`}
                    >
                      <HeartIcon filled={on} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-zinc-50">
                        {h.name}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-mute">
                        {offerFacts(h, now).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p
            className="hud mt-4 flex items-center gap-2.5 text-mute"
            aria-live="polite"
          >
            <span aria-hidden className="flex gap-1">
              {Array.from({ length: PICK_GOAL }, (_, i) => (
                <span
                  key={i}
                  className={`h-1.5 w-5 rounded-full transition-colors ${
                    i < v.picked ? "bg-signal" : "bg-edge"
                  }`}
                />
              ))}
            </span>
            <span>
              <span className="text-zinc-100">{v.picked}</span> of {PICK_GOAL}{" "}
              picked
            </span>
          </p>
        </>
      )}
    </section>
  );
}

/**
 * After the third pick the prompt becomes the hand-off: what Radar is doing
 * with the picks right now, then what they changed and where to see it.
 */
function Learning({
  view,
  taste,
  names,
  onLocate,
}: {
  view: NonNullable<ReturnType<typeof usePicker>["view"]>;
  taste: Taste;
  names: Map<string, string>;
  onLocate: (id: string) => void;
}) {
  const phase = taste.phase;
  const learning = phase?.phase === "learning";
  const updated = phase?.phase === "updated" && view.refreshed ? phase : null;
  const top = updated?.changes.find((c) => names.has(c.hackathonId));
  return (
    <div className="flex items-start gap-3">
      <span className="relative mt-[7px] flex h-2.5 w-2.5 shrink-0">
        {learning && (
          <span className="ping-soft absolute inline-flex h-full w-full rounded-full bg-violet-300" />
        )}
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-violet-300" />
      </span>
      <div className="min-w-0 flex-1" role="status">
        <p className="hud text-violet-300">
          {updated
            ? "Taste updated"
            : learning
              ? "Radar is learning"
              : "Picks saved"}
        </p>
        <h2
          id="picker-title"
          className="mt-1.5 font-medium text-balance text-zinc-50"
        >
          {updated
            ? updated.changes.length
              ? `Your picks moved ${updated.changes.length} ${updated.changes.length === 1 ? "match" : "matches"}.`
              : "Your picks are learned. No scores moved this time."
            : `Your ${PICK_GOAL} picks are saved under Liked.`}
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-300">
          {updated
            ? updated.changes.length
              ? "The list below has re-ranked. Each card that moved shows by how many points."
              : "They stay in Radar's memory and shape how new hackathons are ranked."
            : learning
              ? "Radar is learning from them now. Your matches below re-score on their own, usually within a minute."
              : phase?.phase === "failed"
                ? "Supermemory couldn't be reached, so they aren't shaping the ranking yet. They are still saved."
                : "Radar learns from them, like any heart you press on a match."}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {top ? (
            <button
              type="button"
              onClick={() => onLocate(top.hackathonId)}
              className="btn btn-sm hud border-violet-300/50 bg-violet-300/10 text-violet-200 hover:border-violet-300/80 hover:text-violet-100"
            >
              See what moved
            </button>
          ) : (
            <a href="#matches" className="btn btn-sm hud">
              See your matches
            </a>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={view.close}
        aria-label="Close"
        className="-mt-1 -mr-1 grid h-9 w-9 shrink-0 place-items-center rounded-md text-mute transition hover:bg-white/5 hover:text-zinc-50"
      >
        <XIcon className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
