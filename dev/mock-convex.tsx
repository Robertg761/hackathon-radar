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
import { scoreHackathon } from "../convex/lib/scoring";
import { NOW, arrival, hackathons, responses } from "./mock-data";

const nameOf = (f: FunctionReference<"query" | "mutation" | "action">) =>
  getFunctionName(f).replace("/", ":");

type Status = "liked" | "entered" | "dismissed";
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
  return arrived;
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
      default:
        return responses[name];
    }
  }, [version, state, skip, name, view, arrived]);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
    // Long enough to see the scanning state.
    if (name === "scrape:scanNow") await wait(2500);
    return responses[name] ?? { started: true };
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
