"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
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
    <html lang="en">
      <body style={{ background: "#04070a", color: "#e4e4e7", fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <div style={{ textAlign: "center", maxWidth: 360, padding: 24 }}>
          <h1 style={{ fontSize: 18 }}>Hackathon Radar hit a snag</h1>
          <p style={{ color: "#93a5a8", fontSize: 14 }}>The error has been reported.</p>
          <button
            onClick={() => retry()}
            style={{ marginTop: 8, padding: "8px 16px", borderRadius: 6, border: 0, background: "#5cffb0", color: "#04070a", fontWeight: 700, cursor: "pointer" }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
