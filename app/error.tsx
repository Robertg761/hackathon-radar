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
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center px-6 text-center">
      <div className="brackets w-full rounded-md border border-line bg-panel/80 px-6 py-10">
        <p className="hud flex items-center justify-center gap-2 text-coral">
          <span className="h-2 w-2 rounded-full bg-coral" />
          Signal lost
        </p>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-zinc-50">
          The radar hit a snag
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-mute">
          Something went wrong loading hackathons. It has been reported, and
          your likes and preferences are safe.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="btn btn-signal btn-lg mt-6 text-sm"
        >
          TRY AGAIN
        </button>
      </div>
    </main>
  );
}
