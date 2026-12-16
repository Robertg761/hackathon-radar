"use client";

import { useMemo, useState } from "react";
import { fitLevel, type FitLevel } from "@/convex/lib/fit";

// The radar: every open match is a blip. Distance from the center is fit
// (great fits sit close to you), the angle is time left before the deadline
// (clockwise from 12 o'clock, 0 to 60 days). Blips flare as the beam passes,
// and new ones ripple. Click a blip to jump to its card.

export type Blip = {
  _id: string;
  name: string;
  score: number;
  deadlineAt?: number;
  prizeTotalUsd?: number;
};

const PERIOD = 6; // seconds per sweep
const SCAN_PERIOD = 2.2; // faster while a manual scan is running
const MAX_DAYS = 60;

// Node and the browser disagree on the last digit of Math.cos / Math.sin, so
// anything trigonometric that is rendered on the server is rounded first.
// Without this the tick ring causes a hydration mismatch.
const r2 = (n: number) => Math.round(n * 100) / 100;

const COLOR: Record<FitLevel, string> = {
  great: "#5cffb0",
  good: "#c6ff6b",
  maybe: "#ffb547",
  poor: "#ff6b7d",
};

function place(b: Blip, now: number) {
  const days = b.deadlineAt
    ? Math.max(0, (b.deadlineAt - now) / 86_400_000)
    : MAX_DAYS;
  const angle = (Math.min(days, MAX_DAYS) / MAX_DAYS) * 330 + 4;
  const radius = 14 + (Math.min(150, Math.max(-30, 150 - b.score)) / 180) * 78;
  const rad = ((angle - 90) * Math.PI) / 180;
  return {
    angle,
    x: r2(Math.cos(rad) * radius),
    y: r2(Math.sin(rad) * radius),
  };
}

export function RadarScope({
  blips,
  newIds,
  now,
  scanning = false,
  onSelect,
}: {
  blips: Blip[] | undefined;
  newIds: Set<string>;
  now: number;
  /** A manual scan is running: the beam sweeps faster. */
  scanning?: boolean;
  onSelect: (id: string) => void;
}) {
  const period = scanning ? SCAN_PERIOD : PERIOD;
  const [hover, setHover] = useState<string | null>(null);
  const placed = useMemo(
    () =>
      now === 0 || !blips
        ? []
        : blips
            .slice(0, 40)
            .map((b) => ({ ...b, ...place(b, now), level: fitLevel(b.score) })),
    [blips, now],
  );
  const hovered = placed.find((p) => p._id === hover);

  return (
    <div
      className="relative aspect-square w-full select-none"
      style={{ ["--sweep-period" as string]: `${period}s` }}
    >
      <svg
        viewBox="-100 -100 200 200"
        role="img"
        aria-label={
          blips
            ? `Radar scope showing ${placed.length} open ${placed.length === 1 ? "hackathon" : "hackathons"}. The closer a dot is to the centre, the better the fit; clockwise means more time before the deadline. The same hackathons are listed as cards below.`
            : "Radar scope, loading"
        }
        className="absolute inset-0 h-full w-full overflow-visible"
      >
        <defs>
          <radialGradient id="scope-bg">
            <stop offset="0" stopColor="#0c1a16" />
            <stop offset="1" stopColor="#060b0d" />
          </radialGradient>
        </defs>
        <circle
          r="92"
          fill="url(#scope-bg)"
          stroke="#1d3a30"
          strokeWidth="0.8"
        />
        {[23, 46, 69].map((r) => (
          <circle
            key={r}
            r={r}
            fill="none"
            stroke="#163028"
            strokeWidth="0.5"
            strokeDasharray={r === 46 ? "1 2" : undefined}
          />
        ))}
        <line
          x1="-92"
          y1="0"
          x2="92"
          y2="0"
          stroke="#122620"
          strokeWidth="0.4"
        />
        <line
          x1="0"
          y1="-92"
          x2="0"
          y2="92"
          stroke="#122620"
          strokeWidth="0.4"
        />
        {/* Outer tick ring: days left */}
        {Array.from({ length: 60 }).map((_, i) => {
          const a = ((i * 6 - 90) * Math.PI) / 180;
          const long = i % 5 === 0;
          return (
            <line
              key={i}
              x1={r2(Math.cos(a) * 92)}
              y1={r2(Math.sin(a) * 92)}
              x2={r2(Math.cos(a) * (long ? 87 : 89.5))}
              y2={r2(Math.sin(a) * (long ? 87 : 89.5))}
              stroke={long ? "#2c5a48" : "#1a3229"}
              strokeWidth="0.6"
            />
          );
        })}
        {[
          [0, "NOW"],
          [7, "7D"],
          [14, "14D"],
          [30, "30D"],
          [45, "45D"],
        ].map(([d, label]) => {
          const ang = ((Number(d) / MAX_DAYS) * 330 + 4 - 90) * (Math.PI / 180);
          return (
            <text
              key={label as string}
              x={r2(Math.cos(ang) * 97)}
              y={r2(Math.sin(ang) * 97 + 1.6)}
              textAnchor="middle"
              className="fill-[#6aa78f] font-mono"
              style={{ fontSize: 5.2, letterSpacing: 0.5 }}
            >
              {label}
            </text>
          );
        })}
        <text
          x="2"
          y="-24.5"
          className="fill-[#5a9c82] font-mono"
          style={{ fontSize: 4, letterSpacing: 0.4 }}
        >
          GREAT FIT
        </text>
        <text
          x="2"
          y="-70.5"
          className="fill-[#5a9c82] font-mono"
          style={{ fontSize: 4, letterSpacing: 0.4 }}
        >
          LONG SHOT
        </text>
        {/* You */}
        <circle r="2.4" fill="#5cffb0" />
        <circle
          r="2.4"
          fill="none"
          stroke="#5cffb0"
          strokeWidth="0.6"
          className="ripple"
        />

        {(blips === undefined || blips.length === 0) && (
          <text
            y="34"
            textAnchor="middle"
            className="fill-[#6aa78f] font-mono"
            style={{ fontSize: 5.2, letterSpacing: 1.2 }}
          >
            {blips === undefined ? "ACQUIRING SIGNAL" : "NO SIGNALS YET"}
          </text>
        )}

        {placed.map((p) => {
          const delay = (p.angle / 360) * period - period;
          const isNew = newIds.has(p._id);
          const size = p.level === "great" ? 2.6 : 2;
          return (
            <g
              key={p._id}
              transform={`translate(${p.x} ${p.y})`}
              className="cursor-pointer"
              onMouseEnter={() => setHover(p._id)}
              onMouseLeave={() => setHover((h) => (h === p._id ? null : h))}
              onClick={() => onSelect(p._id)}
            >
              <circle r="7" fill="transparent" />
              {isNew && (
                <circle
                  r={size}
                  fill="none"
                  stroke={COLOR[p.level]}
                  strokeWidth="0.7"
                  className="ripple"
                />
              )}
              <circle
                r={size}
                fill={COLOR[p.level]}
                className="blip"
                style={{
                  animationDelay: `${delay}s`,
                  ["--r" as string]: `${size}px`,
                  ["--r-hot" as string]: `${size * 1.6}px`,
                  filter: `drop-shadow(0 0 2px ${COLOR[p.level]})`,
                }}
              />
              {hover === p._id && (
                <circle
                  r={size + 2.5}
                  fill="none"
                  stroke="#e7fff3"
                  strokeWidth="0.6"
                />
              )}
            </g>
          );
        })}
      </svg>
      {/* Beam */}
      <div className="pointer-events-none absolute inset-[4%] overflow-hidden rounded-full">
        <div
          className="sweep absolute inset-0 rounded-full mix-blend-screen"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, transparent 290deg, rgba(92,255,176,0.05) 310deg, rgba(92,255,176,0.32) 359deg, rgba(92,255,176,0.6) 360deg)",
          }}
        />
      </div>
      {hovered && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-[220px] -translate-x-1/2 -translate-y-[calc(100%+12px)] rounded-md border border-signal/40 bg-ink/95 px-2.5 py-1.5 text-xs shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
          style={{
            // Keep the label inside the scope on narrow screens.
            left: `clamp(96px, ${50 + hovered.x / 2}%, calc(100% - 96px))`,
            top: `${50 + hovered.y / 2}%`,
          }}
        >
          <div className="line-clamp-2 font-medium text-zinc-50">
            {hovered.name}
          </div>
          <div className="hud mt-0.5 text-signal">
            Fit {hovered.score}
            {hovered.deadlineAt
              ? ` · ${Math.max(0, Math.ceil((hovered.deadlineAt - now) / 86_400_000))}d left`
              : ""}
          </div>
        </div>
      )}
    </div>
  );
}

const LEGEND: [FitLevel, string][] = [
  ["great", "Great"],
  ["good", "Good"],
  ["maybe", "Maybe"],
  ["poor", "Poor"],
];

/** How to read the scope: the colour key and the two axes. */
export function ScopeLegend() {
  return (
    <div className="hud mt-3 grid justify-items-center gap-1.5 text-mute">
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {LEGEND.map(([level, label]) => (
          <li key={level} className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="h-2 w-2 rounded-full"
              style={{
                background: COLOR[level],
                boxShadow: `0 0 6px ${COLOR[level]}`,
              }}
            />
            {label}
          </li>
        ))}
      </ul>
      <p className="text-center text-faint">
        Closer = better fit · clockwise = more time
      </p>
    </div>
  );
}
