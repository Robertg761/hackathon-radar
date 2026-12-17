// The picture a pasted link shows (Open Graph / Twitter card), drawn for
// `ImageResponse`, which lays out a subset of CSS: every box is a flex box,
// and text needs the fonts passed in by app/opengraph-image.tsx. It is the
// site's hero in miniature: the same field, wordmark and scope.

import { RadarMark } from "./RadarMark";

export const SHARE_SIZE = { width: 1200, height: 630 };
export const SHARE_ALT =
  "Hackathon Radar: hackathons that fit you, found live. A radar scope with matches as blips, the best fits nearest the centre.";

const INK = "#04070a";
const SIGNAL = "#5cffb0";
const MUTE = "#93a5a8";
const LEVEL = {
  great: SIGNAL,
  good: "#c6ff6b",
  maybe: "#ffb547",
  poor: "#ff6b7d",
} as const;

const r2 = (n: number) => Math.round(n * 100) / 100;
const polar = (deg: number, r: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [r2(Math.cos(a) * r), r2(Math.sin(a) * r)] as const;
};

/** Where the beam points, in degrees clockwise from the top. */
const BEAM = 128;
/** Sample blips: bearing, distance from the centre, fit level, size. */
const BLIPS: [number, number, keyof typeof LEVEL, number][] = [
  [58, 15, "great", 3.6],
  [96, 21, "great", 3.2],
  [112, 12, "great", 3],
  [30, 29, "great", 2.8],
  [74, 37, "good", 2.8],
  [122, 44, "good", 2.6],
  [164, 31, "good", 2.4],
  [18, 52, "maybe", 2.4],
  [205, 48, "good", 2.2],
  [248, 58, "maybe", 2.2],
  [296, 64, "maybe", 2],
  [338, 73, "poor", 2],
  [146, 70, "maybe", 2.2],
  [226, 78, "poor", 1.9],
];

/** The scope, as in the hero: rings, day ticks, a beam with its afterglow. */
function Scope({ size }: { size: number }) {
  // The afterglow. Sectors all end at the beam and reach back by different
  // amounts, so their faint fills add up to a smooth fade with no seams.
  const LAYERS = 44;
  const wedge = Array.from({ length: LAYERS }, (_, i) => {
    const span = ((i + 1) / LAYERS) * 150;
    const [x1, y1] = polar(BEAM - span, 92);
    const [x2, y2] = polar(BEAM, 92);
    return (
      <path
        key={i}
        d={`M0 0 L${x1} ${y1} A92 92 0 0 1 ${x2} ${y2} Z`}
        fill={SIGNAL}
        fillOpacity={r2(0.03 * Math.pow(1 - i / LAYERS, 1.6))}
      />
    );
  });
  const [bx, by] = polar(BEAM, 92);
  return (
    <svg width={size} height={size} viewBox="-100 -100 200 200">
      <defs>
        <radialGradient id="scope-bg">
          <stop offset="0" stopColor="#0c1a16" />
          <stop offset="1" stopColor="#060b0d" />
        </radialGradient>
        <radialGradient id="halo">
          <stop offset="0" stopColor={SIGNAL} stopOpacity="0.22" />
          <stop offset="1" stopColor={SIGNAL} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="99" fill="url(#halo)" />
      <circle r="92" fill="url(#scope-bg)" stroke="#23473a" strokeWidth="0.8" />
      {wedge}
      {[23, 46, 69].map((r) => (
        <circle
          key={r}
          r={r}
          fill="none"
          stroke="#1d3d32"
          strokeWidth="0.5"
          strokeDasharray={r === 46 ? "1 2" : undefined}
        />
      ))}
      <line x1="-92" y1="0" x2="92" y2="0" stroke="#173027" strokeWidth="0.4" />
      <line x1="0" y1="-92" x2="0" y2="92" stroke="#173027" strokeWidth="0.4" />
      {Array.from({ length: 60 }, (_, i) => {
        const long = i % 5 === 0;
        const [x1, y1] = polar(i * 6, 92);
        const [x2, y2] = polar(i * 6, long ? 87 : 89.5);
        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={long ? "#3a7560" : "#214236"}
            strokeWidth="0.6"
          />
        );
      })}
      <line
        x1="0"
        y1="0"
        x2={bx}
        y2={by}
        stroke={SIGNAL}
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.18"
      />
      <line
        x1="0"
        y1="0"
        x2={bx}
        y2={by}
        stroke={SIGNAL}
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      {BLIPS.map(([deg, dist, level, size], i) => {
        const [x, y] = polar(deg, dist);
        return (
          <g key={i}>
            <circle cx={x} cy={y} r={size * 2.4} fill={LEVEL[level]} opacity="0.16" />
            <circle cx={x} cy={y} r={size} fill={LEVEL[level]} />
          </g>
        );
      })}
      {/* The best match, ringed the way a new signal is. */}
      <circle
        cx={polar(58, 15)[0]}
        cy={polar(58, 15)[1]}
        r="7.5"
        fill="none"
        stroke={SIGNAL}
        strokeWidth="0.6"
        opacity="0.7"
      />
      <circle r="2.4" fill={SIGNAL} />
      <circle r="5" fill="none" stroke={SIGNAL} strokeWidth="0.5" opacity="0.5" />
    </svg>
  );
}

/** The page's field: near-black blue-green, a faint grid, two soft glows. */
function Field() {
  const { width, height } = SHARE_SIZE;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: "absolute", top: 0, left: 0 }}
    >
      <defs>
        <radialGradient id="glow-a" cx="0.18" cy="0" r="0.75">
          <stop offset="0" stopColor={SIGNAL} stopOpacity="0.13" />
          <stop offset="1" stopColor={SIGNAL} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="glow-b" cx="1" cy="0.1" r="0.6">
          <stop offset="0" stopColor="#6cc7ff" stopOpacity="0.08" />
          <stop offset="1" stopColor="#6cc7ff" stopOpacity="0" />
        </radialGradient>
        <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
          <path
            d="M48 0 H0 V48"
            fill="none"
            stroke={SIGNAL}
            strokeOpacity="0.05"
            strokeWidth="1"
          />
        </pattern>
      </defs>
      <rect width={width} height={height} fill={INK} />
      <rect width={width} height={height} fill="url(#grid)" />
      <rect width={width} height={height} fill="url(#glow-a)" />
      <rect width={width} height={height} fill="url(#glow-b)" />
    </svg>
  );
}

const SCOPE = 548;
const SCOPE_LEFT = 622;
const SCOPE_TOP = 41;

/** A HUD label over the scope, positioned in the scope's own -100..100 units. */
function ScopeLabel({
  x,
  y,
  children,
  color = "#7fbfa5",
}: {
  x: number;
  y: number;
  children: string;
  color?: string;
}) {
  const k = SCOPE / 200;
  return (
    <div
      style={{
        position: "absolute",
        left: SCOPE_LEFT + (x + 100) * k - 60,
        top: SCOPE_TOP + (y + 100) * k - 11,
        width: 120,
        display: "flex",
        justifyContent: "center",
        fontFamily: "JetBrains Mono",
        fontSize: 15,
        letterSpacing: 1.6,
        color,
      }}
    >
      {children}
    </div>
  );
}

export function ShareImage() {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        background: INK,
        color: "#fafafa",
        fontFamily: "Geist",
      }}
    >
      <Field />
      <div
        style={{
          position: "absolute",
          left: SCOPE_LEFT,
          top: SCOPE_TOP,
          display: "flex",
        }}
      >
        <Scope size={SCOPE} />
      </div>
      <ScopeLabel x={polar(4, 97)[0]} y={polar(4, 97)[1]}>
        NOW
      </ScopeLabel>
      <ScopeLabel x={polar(55, 99)[0] + 1} y={polar(55, 99)[1] - 1}>
        7D
      </ScopeLabel>
      <ScopeLabel x={polar(107, 99)[0] + 2} y={polar(107, 99)[1]}>
        14D
      </ScopeLabel>
      <ScopeLabel x={polar(224, 98)[0] - 1} y={polar(224, 98)[1] + 1}>
        30D
      </ScopeLabel>
      <ScopeLabel x={polar(334, 98)[0] - 1} y={polar(334, 98)[1] - 1}>
        45D
      </ScopeLabel>
      <ScopeLabel x={-13} y={-27} color="#6fb096">
        GREAT FIT
      </ScopeLabel>
      <ScopeLabel x={-13} y={-73} color="#6fb096">
        LONG SHOT
      </ScopeLabel>

      <div
        style={{
          position: "absolute",
          left: 64,
          top: 56,
          bottom: 56,
          width: 560,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <RadarMark size={52} />
          <div
            style={{
              display: "flex",
              gap: 10,
              fontFamily: "Unbounded",
              fontSize: 25,
              letterSpacing: -0.4,
            }}
          >
            <span>HACKATHON</span>
            <span style={{ color: SIGNAL }}>RADAR</span>
          </div>
        </div>

        <div
          style={{
            marginTop: 62,
            display: "flex",
            flexDirection: "column",
            fontFamily: "Unbounded",
            fontSize: 58,
            lineHeight: 1.1,
            letterSpacing: -1.6,
          }}
        >
          <span>Hackathons</span>
          <div style={{ display: "flex", gap: 16 }}>
            <span>that</span>
            <span style={{ color: SIGNAL }}>fit you,</span>
          </div>
          <span>found live.</span>
        </div>

        <div
          style={{
            marginTop: 30,
            display: "flex",
            fontSize: 27,
            lineHeight: 1.4,
            color: "#d4d4d8",
          }}
        >
          Six sites scanned, every match scored with reasons. It learns your
          taste as you go.
        </div>

        <div
          style={{
            marginTop: "auto",
            display: "flex",
            alignItems: "center",
            gap: 12,
            fontFamily: "JetBrains Mono",
            fontSize: 17,
            letterSpacing: 2.2,
            color: MUTE,
          }}
        >
          <div
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              background: SIGNAL,
              boxShadow: `0 0 12px ${SIGNAL}`,
            }}
          />
          <span style={{ color: SIGNAL }}>LIVE</span>
          <span>·</span>
          <span>EVERY POINT EXPLAINED</span>
          <span>·</span>
          <span>NO LOGIN</span>
        </div>
      </div>
    </div>
  );
}
