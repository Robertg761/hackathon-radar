"use client";
// Stand-in for convex/react used only by `npm run dev:mock`, so the UI can be
// previewed and screenshotted without a Convex backend.
//
// It keeps a small in-memory store, so likes, dismissals, preferences, email
// alerts and the calendar link all respond the way they do against the real
// backend (including re-ranking when a preference changes). A reaction is
// "learned" a few seconds later, the way Supermemory's answer arrives late:
// listings that share a theme with it get a taste nudge, and an undo takes
// the nudge away again. Like the backend, a burst of reactions ends in one
// refresh that covers all of them. Reload to reset.
//
// Query-string switches for previewing states:
//   ?live=1          a new hackathon "arrives" 4 seconds after load
//   ?scan=1          a scheduled scan starts on its own shortly after load
//   ?visitor=new     a first-time visitor: no saved preferences (so the page
//                    suggests a country from the browser's time zone) and no
//                    reactions or learned taste (so the page offers the
//                    "pick 3 you'd enter" prompt)
//   ?state=loading   queries never resolve (loading skeletons)
//   ?state=empty     the radar has found nothing yet
//   ?state=old       the backend is a version behind (as a preview build's
//                    is): queries added since then fail, the page carries on
import { getFunctionName, type FunctionReference } from "convex/server";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { countryChoice, isCountryChoice } from "../convex/lib/countries";
import { eligibilityForVisitor } from "../convex/lib/eligibility";
import { decideManualScan, scanMessage } from "../convex/lib/scan";
import { scoreHackathon } from "../convex/lib/scoring";
import {
  citesForgotten,
  claimRefresh,
  tasteChanges,
  type ReactionKind,
  type TasteChange,
} from "../convex/lib/taste";
import { NOW, arrival, hackathons, responses } from "./mock-data";

const nameOf = (f: FunctionReference<"query" | "mutation" | "action">) =>
  getFunctionName(f).replace("/", ":");

type Status = "liked" | "entered" | "dismissed";
type Run = {
  _id: string;
  source: string;
  kind: "listing" | "enrich";
  status: "running" | "ok" | "skipped" | "error";
  startedAt: number;
  finishedAt?: number;
  found?: number;
  inserted?: number;
  note?: string;
};
type ScrapeStatus = { runs: Run[] } & Record<string, unknown>;
type Prefs =
  typeof responses extends Record<string, unknown>
    ? Record<string, unknown>
    : never;

const store = {
  version: 0,
  status: new Map<string, Status>(
    hackathons.flatMap((h) =>
      h.myStatus ? [[h._id, h.myStatus as Status] as const] : [],
    ),
  ),
  reasons: new Map<string, string>(),
  prefs: { ...(responses["preferences:get"] as Prefs) },
  /** Whether preferences are saved; null until something saves them. */
  saved: null as boolean | null,
  email: null as string | null,
  feed: null as string | null,
  // Learned-taste nudges per hackathon, and what the last refresh changed.
  taste: new Map<string, { boost: number; reason: string }>(
    hackathons.flatMap((h) =>
      h.tasteBoost && h.tasteReason
        ? [[h._id, { boost: h.tasteBoost, reason: h.tasteReason }] as const]
        : [],
    ),
  ),
  learning: {
    seq: 0,
    pending: null as {
      actionId: string;
      hackathonId: string;
      name: string;
      kind: ReactionKind;
      since: number;
    } | null,
    /** Reactions noted but not yet reflected in the nudges, oldest first. */
    unlearned: [] as { id: string; kind: ReactionKind; reason?: string }[],
    refreshedAt: null as number | null,
    changes: [] as TasteChange[],
    learned: [...(responses["memory:learned"] as { lines: string[] }).lines],
    learnedAt: (NOW - 3_600_000) as number | null,
  },
  runs: [...(responses["scrapeState:status"] as ScrapeStatus).runs],
  /** Last "Scan now" press that started a scan. */
  claim: null as { at: number; done: boolean } | null,
  /** The scan found the sample "new arrival" hackathon. */
  arrived: false,
  listeners: new Set<() => void>(),
};
// A first-time visitor has reacted to nothing and has no learned taste.
if (
  typeof window !== "undefined" &&
  new URLSearchParams(location.search).get("visitor") === "new"
) {
  store.status.clear();
  store.taste.clear();
  store.learning.learned = [];
  store.learning.learnedAt = null;
}
const bump = () => {
  store.version++;
  store.listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  store.listeners.add(l);
  return () => {
    store.listeners.delete(l);
  };
};
const useVersion = () =>
  useSyncExternalStore(
    subscribe,
    () => store.version,
    () => 0,
  );

// The query string is read after hydration (the server render never sees
// it), so a preview switch can't cause a hydration mismatch.
const noop = () => () => {};
function useParam(key: string) {
  const search = useSyncExternalStore(
    noop,
    () => location.search,
    () => "",
  );
  return new URLSearchParams(search).get(key);
}

// With ?live=1 a new hackathon "arrives" 4 seconds after load, to preview
// the live-update motion.
function useArrived() {
  const live = useParam("live") === "1";
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (!live) return;
    const t = setTimeout(() => setArrived(true), 4000);
    return () => clearTimeout(t);
  }, [live]);
  return arrived || store.arrived;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Play one scan the way the scraper reports it: a run row appears as
 * "running" and is patched when the page has been read, one source after
 * another. The first scan also "finds" the sample new arrival.
 */
async function simulateScan() {
  const steps: (Pick<Run, "source" | "kind"> & {
    ms: number;
    done: Partial<Run>;
  })[] = [
    {
      source: "devpost",
      kind: "listing",
      ms: 1700,
      done: { found: 25, inserted: store.arrived ? 0 : 1 },
    },
    {
      source: "mlh",
      kind: "listing",
      ms: 1500,
      done: { found: 48, inserted: 0, note: "Page unchanged" },
    },
    {
      source: "devpost.com",
      kind: "enrich",
      ms: 1500,
      done: { found: 1, note: arrival.name },
    },
  ];
  for (const { ms, done, ...step } of steps) {
    await wait(250);
    const run: Run = {
      ...step,
      _id: `sim-${step.source}-${Date.now()}`,
      status: "running",
      startedAt: Date.now(),
    };
    store.runs = [run, ...store.runs].slice(0, 8);
    bump();
    await wait(ms);
    store.runs = store.runs.map((r) =>
      r._id === run._id
        ? { ...r, ...done, status: "ok", finishedAt: Date.now() }
        : r,
    );
    if (step.source === "devpost") store.arrived = true;
    bump();
  }
}

/** How long the sample backend takes to "learn" a reaction, or forget one. */
const LEARN_MS = 7000;
const FORGET_MS = 3000;

/**
 * Stand-in for the Supermemory round trip: some seconds after a reaction,
 * the top unreacted listings that share a theme with it get a nudge (up for
 * a like or entry, down for a dismissal). An undo removes the nudges that
 * cite the hackathon. Records what moved, like `hackathons.setTaste`.
 *
 * As on the backend, a refresh that comes due while a newer reaction is on
 * its way is skipped (the same `claimRefresh` rule), so three quick likes
 * end in one refresh that learns from all three.
 */
function learnLater(id: string, kind: ReactionKind, reason?: string) {
  const source = [arrival, ...hackathons].find((h) => h._id === id);
  if (!source) return;
  const actionId = String(++store.learning.seq);
  store.learning.unlearned.push({ id, kind, reason });
  store.learning.pending = {
    actionId,
    hackathonId: id,
    name: source.name,
    kind,
    since: Date.now(),
  };
  setTimeout(
    () => {
      const claim = claimRefresh(store.learning.pending, actionId, Date.now());
      if (claim.decision === "skip") return;
      const before = [...store.taste].map(([hid, t]) => ({
        id: hid,
        boost: t.boost,
      }));
      for (const reaction of store.learning.unlearned.splice(0)) learn(reaction);
      const after = [...store.taste].map(([hid, t]) => ({
        id: hid,
        boost: t.boost,
      }));
      store.learning.changes = tasteChanges(before, after);
      store.learning.refreshedAt = Date.now();
      store.learning.learnedAt = Date.now();
      store.learning.pending = null;
      bump();
    },
    kind === "clear" ? FORGET_MS : LEARN_MS,
  );
}

/** Apply one reaction to the sample nudges and the learned summary. */
function learn({
  id,
  kind,
  reason,
}: {
  id: string;
  kind: ReactionKind;
  reason?: string;
}) {
  const source = [arrival, ...hackathons].find((h) => h._id === id);
  if (!source) return;
  // The latest reaction replaces whatever was learned from this one before.
  for (const [hid, t] of store.taste)
    if (citesForgotten(t.reason, [source.name])) store.taste.delete(hid);
  const about = `hackathons like ${source.name}`;
  store.learning.learned = store.learning.learned.filter(
    (l) => !l.endsWith(about),
  );
  if (kind === "clear") return;
  const sign = kind === "dismiss" ? -1 : 1;
  const verb =
    kind === "dismiss" ? "dismissed" : kind === "entered" ? "entered" : "liked";
  const candidates = ranked(store.arrived)
    .filter((h) => !h.myStatus && h._id !== id)
    .slice(0, 12);
  for (const h of candidates) {
    const shared = h.themes.filter((t) => source.themes.includes(t));
    const locked =
      Boolean(h.requiredPlatform) && Boolean(source.requiredPlatform);
    const similarity = shared.length + Number(locked);
    if (similarity === 0) continue;
    const nudge = sign * (4 + 4 * similarity);
    const existing = store.taste.get(h._id);
    // Keep an equally strong independent sample memory instead of
    // deleting it when an opposite reaction happens to cancel it.
    if (existing && Math.abs(existing.boost) >= Math.abs(nudge)) continue;
    const boost = Math.max(-20, Math.min(20, (existing?.boost ?? 0) + nudge));
    if (boost === 0) store.taste.delete(h._id);
    else
      store.taste.set(h._id, {
        boost,
        reason: `Similar to one you ${verb}: ${source.name}`,
      });
  }
  store.learning.learned = [
    kind === "dismiss"
      ? `${reason ? `Passes ("${reason}")` : "Passes"} on ${about}`
      : `${kind === "entered" ? "Enters" : "Likes"} ${about}`,
    ...store.learning.learned,
  ].slice(0, 8);
}

/** The mock's `taste:status`. */
function tasteStatus() {
  const all = [arrival, ...hackathons];
  const reactions = [...store.status].reverse();
  const count = (s: Status) => reactions.filter(([, v]) => v === s).length;
  return {
    ready: true,
    pending: store.learning.pending && {
      hackathonId: store.learning.pending.hackathonId,
      name: store.learning.pending.name,
      kind: store.learning.pending.kind,
      since: store.learning.pending.since,
    },
    refreshedAt: store.learning.refreshedAt,
    changes: store.learning.changes,
    failedAt: null,
    reactions: {
      liked: count("liked"),
      entered: count("entered"),
      dismissed: count("dismissed"),
    },
    recent: reactions.slice(0, 4).map(([hackathonId, status]) => ({
      hackathonId,
      name: all.find((h) => h._id === hackathonId)?.name ?? "",
      status,
      reason: store.reasons.get(hackathonId),
    })),
    learned: store.learning.learned,
    learnedAt: store.learning.learnedAt,
  };
}

/** The mock's `scrape:scanNow`: the real cooldown rules over the mock runs. */
async function scanNow() {
  const now = Date.now();
  const decision = decideManualScan(
    {
      lastClaimAt: store.claim?.at,
      lastClaimDone: store.claim?.done,
      runningSince: store.runs.find((r) => r.status === "running")?.startedAt,
      lastListingOkAt: store.runs.find(
        (r) => r.kind === "listing" && r.status === "ok",
      )?.startedAt,
    },
    now,
  );
  await wait(150);
  if (!decision.start) {
    const { state, lastScanAt, retryAt } = decision;
    return {
      started: false,
      state,
      reason: scanMessage(decision, now),
      lastScanAt,
      retryAt,
    };
  }
  const claim = { at: now, done: false };
  store.claim = claim;
  await simulateScan();
  claim.done = true;
  return { started: true, state: "started" };
}

let scheduledScan = false;
/** With ?scan=1 a scheduled (not pressed) scan starts soon after load. */
function useScheduledScan() {
  const on = useParam("scan") === "1";
  useEffect(() => {
    if (!on || scheduledScan) return;
    // Once per page load, whichever query hook gets here first.
    scheduledScan = true;
    setTimeout(() => void simulateScan(), 1500);
  }, [on]);
}

/** Saved preferences exist, unless this is a ?visitor=new preview. */
const prefsSaved = () =>
  store.saved ?? new URLSearchParams(location.search).get("visitor") !== "new";

/** Re-score every sample row with the current preferences, like the backend. */
function ranked(arrived: boolean) {
  const rows = arrived ? [arrival, ...hackathons] : hackathons;
  return rows
    .map((h) => {
      const taste = store.taste.get(h._id);
      const prefs = store.prefs as Parameters<typeof scoreHackathon>[1];
      const eligible = eligibilityForVisitor(h, prefs.country);
      const { score, reasons } = scoreHackathon(
        {
          ...h,
          eligible,
          tasteBoost: taste?.boost,
          tasteReason: taste?.reason,
        },
        prefs,
        NOW,
      );
      return {
        ...h,
        eligible,
        score,
        scoreReasons: reasons,
        myStatus: store.status.get(h._id),
        dismissReason: store.reasons.get(h._id),
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** Answer one query from the store. `undefined` means still loading. */
function answer(
  name: string,
  args: unknown,
  state: string | null,
  arrived: boolean,
) {
  if (args === "skip" || state === "loading") return undefined;
  switch (name) {
    case "hackathons:list": {
      if (state === "empty") return [];
      const view = (args as { view?: string } | undefined)?.view;
      const rows = ranked(arrived);
      return view === "matches"
        ? rows.filter((h) => h.myStatus !== "dismissed")
        : rows.filter((h) => h.myStatus === view);
    }
    case "preferences:get":
      return { ...store.prefs, saved: prefsSaved() };
    case "alerts:mine":
      return { email: store.email, ready: true };
    case "calendar:myFeed":
      return store.feed;
    case "taste:status":
      return state === "old"
        ? new Error("Could not find public function for 'taste:status'")
        : tasteStatus();
    case "scrapeState:status":
      return { ...(responses[name] as ScrapeStatus), runs: store.runs };
    default:
      return responses[name];
  }
}

export function useQuery(f: FunctionReference<"query">, args?: unknown) {
  const arrived = useArrived();
  useScheduledScan();
  const version = useVersion();
  const state = useParam("state");
  const name = nameOf(f);
  const key = JSON.stringify(args ?? null);
  return useMemo(() => {
    void version;
    return answer(name, JSON.parse(key) ?? undefined, state, arrived);
  }, [version, state, name, key, arrived]);
}

/** Several queries at once; the real hook returns failures as Error values. */
export function useQueries(
  queries: Record<string, { query: FunctionReference<"query">; args: unknown }>,
) {
  const arrived = useArrived();
  const version = useVersion();
  const state = useParam("state");
  const key = JSON.stringify(
    Object.entries(queries).map(([k, q]) => [k, nameOf(q.query), q.args]),
  );
  return useMemo(() => {
    void version;
    const list = JSON.parse(key) as [string, string, unknown][];
    return Object.fromEntries(
      list.map(([k, name, args]) => [k, answer(name, args, state, arrived)]),
    );
  }, [version, state, key, arrived]);
}

export function useMutation(f: FunctionReference<"mutation">) {
  const name = nameOf(f);
  return useCallback(
    async (args?: Record<string, unknown>) => {
      await wait(120);
      switch (name) {
        case "hackathons:act": {
          const { id, kind, reason } = args as {
            id: string;
            kind: string;
            reason?: string;
          };
          store.reasons.delete(id);
          if (kind === "dismiss" && reason) store.reasons.set(id, reason);
          // Re-inserting keeps the map in "latest reaction last" order.
          store.status.delete(id);
          if (kind !== "clear")
            store.status.set(
              id,
              kind === "like"
                ? "liked"
                : kind === "dismiss"
                  ? "dismissed"
                  : "entered",
            );
          learnLater(id, kind as ReactionKind, reason);
          break;
        }
        case "preferences:update": {
          const { visitorId: _visitorId, ...patch } = args ?? {};
          void _visitorId;
          if (patch.country !== undefined && !isCountryChoice(patch.country))
            throw new Error("Pick a country from the list.");
          Object.assign(store.prefs, patch);
          store.saved = true;
          break;
        }
        case "preferences:suggestCountry": {
          // Like the backend: only a visitor with nothing saved gets one.
          if (!prefsSaved()) {
            store.prefs.country = countryChoice(args?.country);
            store.saved = true;
          }
          break;
        }
        case "alerts:subscribe": {
          const email = String(args?.email ?? "")
            .trim()
            .toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
            throw new Error("That doesn't look like an email address.");
          store.email = email;
          break;
        }
        case "alerts:unsubscribe":
          store.email = null;
          break;
        case "calendar:createFeed":
          store.feed = "sample-feed-token";
          break;
      }
      bump();
      return null;
    },
    [name],
  );
}

export function useAction(f: FunctionReference<"action">) {
  const name = nameOf(f);
  return useCallback(async () => {
    if (name === "scrape:scanNow") return scanNow();
    if (name === "memory:learned") {
      await wait(400);
      store.learning.learnedAt = Date.now();
      bump();
      return { ready: true, lines: store.learning.learned };
    }
    return responses[name] ?? null;
  }, [name]);
}

export class ConvexReactClient {
  constructor(public url: string) {}
}
export function ConvexProvider({
  children,
}: {
  children: ReactNode;
  client: unknown;
}) {
  return <>{children}</>;
}
// Freeze the clock so countdowns match the sample data.
if (typeof window !== "undefined") {
  const offset = NOW - Date.now();
  const RealDate = Date;
  Date.now = () => RealDate.prototype.getTime.call(new RealDate()) + offset;
}
