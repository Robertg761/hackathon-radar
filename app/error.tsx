"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

// Friendly fallback for errors inside the page (for example a Convex query that
// fails). Reported to Sentry; "Try again" re-renders the page.
export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-lg font-semibold text-zinc-50">The radar hit a snag</h1>
      <p className="text-sm text-zinc-400">
        Something went wrong loading hackathons. It has been reported, and your
        likes and preferences are safe.
      </p>
      <button
        onClick={() => retry()}
        className="mt-2 rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-300"
      >
        Try again
      </button>
    </main>
  );
}
