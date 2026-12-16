"use client";

import { useEffect, useState } from "react";

const KEY = "hackathon-radar-intro-done";

const STEPS = [
  {
    n: "1",
    title: "Scans the web for you",
    body: "Firecrawl reads Devpost, MLH, Luma, Devfolio, DoraHacks and lablab.ai on a schedule and turns every listing into one clean record. Duplicates across sites merge into one.",
  },
  {
    n: "2",
    title: "Scores the fit, and shows why",
    body: "Online? Open to Canada? Locked to a sponsor's platform? Enough time to build? Every point is explained. Tap “Why this score”.",
  },
  {
    n: "3",
    title: "Learns your taste",
    body: "Like, dismiss with a reason, or mark entered. Supermemory remembers it and re-ranks what comes next, just for you. No login.",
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
    <section className="card-in relative mb-6 overflow-hidden rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-zinc-900/60 to-sky-500/5 p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-widest text-emerald-300 uppercase">
            How it works
          </p>
          <h2 className="mt-1 text-lg font-semibold">
            Stop scrolling hackathon lists. Let the radar find the good ones.
          </h2>
        </div>
        <button
          onClick={onClose}
          className="shrink-0 rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-300"
        >
          Got it
        </button>
      </div>
      <ol className="mt-4 grid gap-3 sm:grid-cols-3">
        {STEPS.map((s) => (
          <li
            key={s.n}
            className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4"
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-400/15 font-mono text-xs text-emerald-300">
              {s.n}
            </span>
            <p className="mt-2 text-sm font-medium text-zinc-100">{s.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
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
    show: () => setOpen(true),
    close: () => {
      localStorage.setItem(KEY, "1");
      setOpen(false);
    },
  };
}
