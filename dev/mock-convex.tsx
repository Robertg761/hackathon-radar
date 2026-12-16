"use client";
// Stand-in for convex/react used only by `npm run dev:mock`, so the UI can be
// previewed and screenshotted without a Convex backend.
import { getFunctionName, type FunctionReference } from "convex/server";
import { useEffect, useState, type ReactNode } from "react";
import { NOW, arrival, responses } from "./mock-data";

const nameOf = (f: FunctionReference<"query" | "mutation" | "action">) =>
  getFunctionName(f).replace("/", ":");

// With ?live=1 a new hackathon "arrives" 4 seconds after load, to preview
// the live-update motion.
function useArrived() {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (!location.search.includes("live=1")) return;
    const t = setTimeout(() => setArrived(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return arrived;
}

export function useQuery(f: FunctionReference<"query">, args?: unknown) {
  const arrived = useArrived();
  if (args === "skip") return undefined;
  const name = nameOf(f);
  let res = responses[name];
  if (name === "hackathons:list" && arrived)
    res = [arrival, ...(res as object[])];
  if (
    name === "hackathons:list" &&
    (args as { view?: string })?.view !== "matches"
  ) {
    const v = (args as { view: string }).view;
    return (res as { myStatus?: string }[]).filter(
      (h) =>
        h.myStatus ===
        v
          .replace(/s$/, "")
          .replace("dismisse", "dismissed")
          .replace("entere", "entered"),
    );
  }
  return res;
}
export const useMutation = () => async () => null;
export const useAction = (f: FunctionReference<"action">) => async () =>
  responses[nameOf(f)] ?? { started: true };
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
