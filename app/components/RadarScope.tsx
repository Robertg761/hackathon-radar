"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fitLevel, type FitLevel } from "@/convex/lib/fit";
import {
  CRUISE_PERIOD,
  FAST_PERIOD,
  behindBeam,
  bloom,
  crossed,
  easeSpeed,
  echo,
  glow,
  speedFor,
} from "@/lib/radar";

// The radar: every open match is a blip. Distance from the center is fit
// (great fits sit close to you), the bearing is time left before the deadline
// (clockwise from 12 o'clock, 0 to 60 days). Click a blip to jump to its card.
//
// It behaves like a real scope. One clock, the beam's bearing, drives the
// whole picture (see lib/radar.ts): the beam turns clockwise with its
// afterglow trailing behind, a blip is painted at the moment the beam crosses
// it and then fades until the next pass, and a blip that has just arrived
// stays dark until the beam first finds it. The first picture is built by a
// fast acquisition sweep, and the beam speeds up again while a scan runs.
// Frames are drawn straight to the DOM, so the page does not re-render.

export type Blip = {
  _id: string;
  name: string;
  score: number;
  deadlineAt?: number;
  prizeTotalUsd?: number;
};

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
  const [hover, setHover] = useState<string | null>(null);
  const placed = useMemo(
    () =>
      now === 0 || !blips
        ? []
        : blips.slice(0, 40).map((b) => {
            const level = fitLevel(b.score);
            return {
              ...b,
              ...place(b, now),
              level,
              size: level === "great" ? 2.6 : 2,
            };
          }),
    [blips, now],
  );
  const hovered = placed.find((p) => p._id === hover);

  const root = useRef<HTMLDivElement>(null);
  const beam = useRef<HTMLDivElement>(null);
  // What the frame loop reads. Kept in a ref so new data never restarts it.
  const picture = useRef({ placed, hover, newIds, scanning });
  useEffect(() => {
    picture.current = { placed, hover, newIds, scanning };
  });

  useEffect(() => {
    const el = root.current;
    const beamEl = beam.current;
    if (!el || !beamEl) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

    type Node = {
      g: SVGGElement;
      dot: SVGCircleElement;
      ring: SVGCircleElement | null;
      /** The radii React rendered, to put back when the loop stops. */
      dotR: string;
      ringR: string;
    };
    const nodes = new Map<string, Node>();
    // Per blip: how far behind the beam it was last frame, and whether the
    // beam has found it yet.
    const seen = new Map<string, { behind?: number; found: boolean }>();
    let bearing = 0;
    let speed = speedFor(FAST_PERIOD);
    let swept = 0; // degrees turned since there was something to find
    let last = 0;
    let raf = 0;
    let inView = true;

    const nodeFor = (id: string) => {
      const known = nodes.get(id);
      if (known?.g.isConnected) return known;
      const g = el.querySelector<SVGGElement>(`[data-blip="${CSS.escape(id)}"]`);
      const dot = g?.querySelector<SVGCircleElement>(".blip-dot");
      if (!g || !dot) return null;
      const ring = g.querySelector<SVGCircleElement>(".blip-ring");
      const node = {
        g,
        dot,
        ring,
        dotR: dot.getAttribute("r") ?? "2",
        ringR: ring?.getAttribute("r") ?? "3.6",
      };
      nodes.set(id, node);
      return node;
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      // A long gap (tab in the background) must not fling the beam round.
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
      last = t;
      const { placed, hover, newIds, scanning } = picture.current;
      const acquiring = placed.length === 0 || swept < 360;
      const period = scanning || acquiring ? FAST_PERIOD : CRUISE_PERIOD;
      speed = easeSpeed(speed, speedFor(period), dt);
      const step = speed * dt;
      bearing = (bearing + step) % 360;
      if (placed.length > 0) swept += step;
      beamEl.style.transform = `rotate(${bearing.toFixed(2)}deg)`;

      for (const p of placed) {
        const node = nodeFor(p._id);
        if (!node) continue;
        let s = seen.get(p._id);
        if (!s) seen.set(p._id, (s = { found: false }));
        const behind = behindBeam(bearing, p.angle);
        if (!s.found && crossed(s.behind, behind)) s.found = true;
        s.behind = behind;
        if (!s.found) {
          node.g.style.opacity = "0";
          node.g.style.pointerEvents = "none";
          continue;
        }
        node.g.style.opacity = "1";
        node.g.style.pointerEvents = "auto";
        // A blip under the pointer stays lit so it can be read.
        const lit = hover === p._id ? 1 : glow(behind);
        node.dot.style.opacity = lit.toFixed(3);
        node.dot.setAttribute("r", (p.size * bloom(behind)).toFixed(2));
        if (node.ring) {
          const ring = newIds.has(p._id) ? echo(behind) : { scale: 1, opacity: 0 };
          node.ring.style.opacity = ring.opacity.toFixed(3);
          node.ring.setAttribute("r", (p.size * ring.scale).toFixed(2));
        }
      }
      if (seen.size > placed.length + 40) {
        const live = new Set(placed.map((p) => p._id));
        for (const id of seen.keys()) if (!live.has(id)) seen.delete(id);
      }
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    };
    // Hand the picture back to the stylesheet: every blip steady and visible.
    const still = () => {
      stop();
      delete el.dataset.live;
      beamEl.style.transform = "";
      for (const { g, dot, ring, dotR, ringR } of nodes.values()) {
        g.style.opacity = "";
        g.style.pointerEvents = "";
        dot.style.opacity = "";
        dot.setAttribute("r", dotR);
        ring?.style.removeProperty("opacity");
        ring?.setAttribute("r", ringR);
      }
      nodes.clear();
      seen.clear();
      swept = 0;
    };
    const sync = () => {
      if (calm.matches) return still();
      el.dataset.live = "";
      if (inView && !raf) raf = requestAnimationFrame(frame);
      if (!inView) stop();
    };

    // No point turning the beam while the scope is scrolled out of view.
    const watcher = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    watcher.observe(el);
    calm.addEventListener("change", sync);
    sync();
    return () => {
      watcher.disconnect();
      calm.removeEventListener("change", sync);
      still();
    };
  }, []);

  return (
    <div ref={root} className="scope relative aspect-square w-full select-none">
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
          const isNew = newIds.has(p._id);
          const size = p.size;
          return (
            <g
              key={p._id}
              data-blip={p._id}
              transform={`translate(${p.x} ${p.y})`}
              className="blip-g cursor-pointer"
              onMouseEnter={() => setHover(p._id)}
              onMouseLeave={() => setHover((h) => (h === p._id ? null : h))}
              onClick={() => onSelect(p._id)}
            >
              <circle r="7" fill="transparent" />
              {/* Echo ring: sent out each time the beam paints a new blip.
                  With motion off it is a steady ring that marks it as new. */}
              {isNew && (
                <circle
                  r={size + 1.6}
                  fill="none"
                  stroke={COLOR[p.level]}
                  strokeWidth="0.7"
                  className="blip-ring"
                />
              )}
              <circle
                r={size}
                fill={COLOR[p.level]}
                className="blip-dot"
                style={{ filter: `drop-shadow(0 0 2px ${COLOR[p.level]})` }}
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
      {/* Beam: a sharp leading edge at 12 o'clock of this layer, with the
          phosphor afterglow trailing anticlockwise behind it. The frame loop
          turns the whole layer clockwise. */}
      <div className="pointer-events-none absolute inset-[4%] overflow-hidden rounded-full">
        <div
          ref={beam}
          className="absolute inset-0 rounded-full mix-blend-screen will-change-transform"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, transparent 200deg, rgba(92,255,176,0.015) 235deg, rgba(92,255,176,0.05) 285deg, rgba(92,255,176,0.13) 330deg, rgba(92,255,176,0.3) 356deg, rgba(92,255,176,0.5) 360deg)",
          }}
        >
          <span className="absolute top-0 left-1/2 h-1/2 w-px -translate-x-1/2 bg-gradient-to-t from-signal to-signal/50 shadow-[0_0_6px_rgba(92,255,176,0.8)]" />
        </div>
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
