"use client";

import { useState } from "react";
import { useStoredFlag } from "./hooks";

const KEY = "hackathon-radar-intro-done";

const STEPS = [
  {
    n: "01",
    tag: "Firecrawl",
    title: "Scans the web",
    body: "Devpost, MLH, Luma, Devfolio, DoraHacks and lablab.ai are read on a schedule. Every listing becomes one clean record, and duplicates across sites merge.",
  },
  {
    n: "02",
    tag: "Convex",
    title: "Scores the fit, shows why",
    body: "Online? Open to your country? Locked to a sponsor's platform? Enough time to build? Every point is explained, and new matches appear live.",
  },
  {
    n: "03",
    tag: "Supermemory",
    title: "Learns your taste",
    body: "Like, dismiss with a reason, or mark entered. Your own memory space re-ranks what comes next. No login.",
  },
];

/** First-visit walkthrough. Hidden after "Got it", reopened from the header. */
export function Intro({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <section
      id="intro"
      aria-labelledby="intro-title"
      className="card-in brackets mb-8 scroll-mt-4 rounded-md border border-line bg-panel/70 p-4 sm:p-6"
    >
      <div className="flex items-center justify-between gap-4">
        <h2 id="intro-title" className="hud text-signal">
          How it works
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="btn btn-on btn-sm hud shrink-0"
        >
          Got it
        </button>
      </div>
      <ol className="mt-4 grid gap-4 sm:mt-5 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-line">
        {STEPS.map((s) => (
          <li
            key={s.n}
            className="flex gap-3.5 sm:block sm:px-6 sm:first:pl-0 sm:last:pr-0"
          >
            <span
              aria-hidden
              className="w-9 shrink-0 font-display text-xl leading-7 font-bold text-signal sm:text-2xl"
            >
              {s.n}
            </span>
            <div className="min-w-0 sm:mt-2">
              <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="font-medium text-zinc-50">{s.title}</span>
                <span className="hud text-mute">{s.tag}</span>
              </p>
              <p className="mt-1 text-sm leading-relaxed text-mute">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Whether to show the intro: on the first visit, until dismissed. `hold`
 * keeps it from opening by itself while something else has the first-time
 * visitor's attention (the "pick 3" prompt); the header button still opens it.
 */
export function useIntro(hold = false) {
  const [seen, markSeen] = useStoredFlag(KEY);
  // Set once the visitor opens it themselves.
  const [asked, setAsked] = useState(false);
  return {
    open: asked || (seen === false && !hold),
    show: () => {
      setAsked(true);
      setTimeout(
        () =>
          document
            .getElementById("intro")
            ?.scrollIntoView({ behavior: "smooth", block: "center" }),
        50,
      );
    },
    close: () => {
      markSeen();
      setAsked(false);
    },
  };
}
