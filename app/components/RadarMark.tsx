// The radar logo mark. Plain SVG with no hooks, so the page, the generated
// app icon and the share image (app/opengraph-image.tsx) all draw the same
// mark. `app/icon.svg` is this drawing saved as a file.

export const MARK = { field: "#07110e", signal: "#5cffb0" } as const;

export function RadarMark({
  size = 34,
  sweeping = false,
}: {
  size?: number;
  /** Turn the beam (the `.sweep` animation in globals.css). Page only. */
  sweeping?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden
      className="shrink-0"
    >
      <circle
        cx="20"
        cy="20"
        r="18.5"
        fill={MARK.field}
        stroke={MARK.signal}
        strokeOpacity="0.5"
      />
      <circle
        cx="20"
        cy="20"
        r="12"
        fill="none"
        stroke={MARK.signal}
        strokeOpacity="0.25"
      />
      <circle
        cx="20"
        cy="20"
        r="5.5"
        fill="none"
        stroke={MARK.signal}
        strokeOpacity="0.25"
      />
      <g className={sweeping ? "sweep" : undefined}>
        <path
          d="M20 20 L20 1.5 A18.5 18.5 0 0 1 36 11 Z"
          fill={MARK.signal}
          fillOpacity="0.35"
        />
        <line
          x1="20"
          y1="20"
          x2="36"
          y2="11"
          stroke={MARK.signal}
          strokeWidth="1.2"
        />
      </g>
      <circle cx="27" cy="13" r="2" fill={MARK.signal} />
      <circle cx="12.5" cy="25" r="1.5" fill={MARK.signal} opacity="0.6" />
    </svg>
  );
}
