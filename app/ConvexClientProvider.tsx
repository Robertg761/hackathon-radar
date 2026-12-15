"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const convex = url ? new ConvexReactClient(url) : null;

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  if (!convex) {
    return (
      <div className="mx-auto max-w-xl p-10 text-sm text-zinc-400">
        <h1 className="mb-2 text-lg font-semibold text-zinc-100">Hackathon Radar</h1>
        <p>
          <code className="text-zinc-200">NEXT_PUBLIC_CONVEX_URL</code> is not set. Run{" "}
          <code className="text-zinc-200">npx convex dev</code> locally, or deploy with{" "}
          <code className="text-zinc-200">npx convex deploy --cmd &apos;npm run build&apos;</code>.
        </p>
      </div>
    );
  }
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
