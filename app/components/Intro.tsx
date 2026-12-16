"use client";

import { useEffect, useState } from "react";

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
    body: "Online? Open to Canada? Locked to a sponsor's platform? Enough time to build? Every point is explained, and new matches appear live.",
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
      className="card-in brackets mb-8 rounded-md border border-line bg-panel/70 p-5 sm:p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <p className="hud text-signal">How it works</p>
        <button
          onClick={onClose}
          className="hud shrink-0 rounded-md border border-signal/50 px-3 py-1.5 text-signal hover:bg-signal/10"
        >
          Got it
        </button>
      </div>
      <ol className="mt-4 grid gap-5 sm:grid-cols-3 sm:gap-6">
        {STEPS.map((s) => (
          <li key={s.n} className="border-l border-line pl-4">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-2xl font-bold text-signal/90">
                {s.n}
              </span>
              <span className="hud text-zinc-500">{s.tag}</span>
            </div>
            <p className="mt-2 font-medium text-zinc-100">{s.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-zinc-400">
              {s.body}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Whether to show the intro: on the first visit, until dismissed. */
export function useIntro() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!localStorage.getItem(KEY)) queueMicrotask(() => setOpen(true));
  }, []);
  return {
    open,
    show: () => {
      setOpen(true);
      setTimeout(
        () =>
          document
            .getElementById("intro")
            ?.scrollIntoView({ behavior: "smooth", block: "center" }),
        50,
      );
    },
    close: () => {
      localStorage.setItem(KEY, "1");
      setOpen(false);
    },
  };
}
