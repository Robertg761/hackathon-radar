"use client";
// Stand-in for convex/react used only by `npm run dev:mock`, so the UI can be
// previewed and screenshotted without a Convex backend.
//
// It keeps a small in-memory store, so likes, dismissals, preferences, email
// alerts and the calendar link all respond the way they do against the real
// backend (including re-ranking when a preference changes). Reload to reset.
//
// Query-string switches for previewing states:
//   ?live=1          a new hackathon "arrives" 4 seconds after load
//   ?scan=1          a scheduled scan starts on its own shortly after load
//   ?state=loading   queries never resolve (loading skeletons)
//   ?state=empty     the radar has found nothing yet
import { getFunctionName, type FunctionReference } from "convex/server";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { decideManualScan, scanMessage } from "../convex/lib/scan";
import { scoreHackathon } from "../convex/lib/scoring";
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
  email: null as string | null,
  feed: null as string | null,
  runs: [...(responses["scrapeState:status"] as ScrapeStatus).runs],
  /** Last "Scan now" press that started a scan. */
  claim: null as { at: number; done: boolean } | null,
  /** The scan found the sample "new arrival" hackathon. */
  arrived: false,
  listeners: new Set<() => void>(),
};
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

/** Re-score every sample row with the current preferences, like the backend. */
function ranked(arrived: boolean) {
  const rows = arrived ? [arrival, ...hackathons] : hackathons;
  return rows
    .map((h) => {
      const { score, reasons } = scoreHackathon(
        h,
        store.prefs as Parameters<typeof scoreHackathon>[1],
        NOW,
      );
      return {
        ...h,
        score,
        scoreReasons: reasons,
        myStatus: store.status.get(h._id),
        dismissReason: store.reasons.get(h._id),
      };
    })
    .sort((a, b) => b.score - a.score);
}

export function useQuery(f: FunctionReference<"query">, args?: unknown) {
  const arrived = useArrived();
  useScheduledScan();
  const version = useVersion();
  const state = useParam("state");
  const skip = args === "skip";
  const name = nameOf(f);
  const view = (args as { view?: string } | undefined)?.view;
  return useMemo(() => {
    void version;
    if (skip) return undefined;
    if (state === "loading") return undefined;
    switch (name) {
      case "hackathons:list": {
        if (state === "empty") return [];
        const rows = ranked(arrived);
        return view === "matches"
          ? rows.filter((h) => h.myStatus !== "dismissed")
          : rows.filter((h) => h.myStatus === view);
      }
      case "preferences:get":
        return { ...store.prefs };
      case "alerts:mine":
        return { email: store.email, ready: true };
      case "calendar:myFeed":
        return store.feed;
      case "scrapeState:status":
        return { ...(responses[name] as ScrapeStatus), runs: store.runs };
      default:
        return responses[name];
    }
  }, [version, state, skip, name, view, arrived]);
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
          if (kind === "clear") store.status.delete(id);
          else
            store.status.set(
              id,
              kind === "like"
                ? "liked"
                : kind === "dismiss"
                  ? "dismissed"
                  : "entered",
            );
          break;
        }
        case "preferences:update": {
          const { visitorId: _visitorId, ...patch } = args ?? {};
          void _visitorId;
          Object.assign(store.prefs, patch);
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
