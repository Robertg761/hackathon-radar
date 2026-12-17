// Pure maths for the radar scope. One clock (the beam's bearing) drives the
// whole picture, the way a real plan-position radar works: the beam turns
// clockwise, a blip is painted at the moment the beam crosses its bearing,
// and the phosphor then fades until the next pass. Keeping this free of React
// and the DOM makes the behaviour easy to unit test.

/** Seconds per revolution once the picture is built. */
export const CRUISE_PERIOD = 6;
/** Seconds per revolution while acquiring the first picture or scanning. */
export const FAST_PERIOD = 2.4;

/** How dim a blip gets just before the beam comes round again. */
export const GLOW_FLOOR = 0.2;
/** Degrees of beam travel for the phosphor to fade to about a third. */
const PERSISTENCE = 75;
/** Degrees of beam travel for the bloom at the moment of the hit to settle. */
const BLOOM = 14;
/** Degrees of beam travel over which a new blip's echo ring expands. */
const ECHO = 110;
/** Seconds for the beam to settle to a new speed. */
const SPIN_UP = 0.7;

const turn = (deg: number) => ((deg % 360) + 360) % 360;

/**
 * How far the beam has travelled past a bearing, in degrees from 0 (the beam
 * is on it right now) up to just under 360 (it is about to come round again).
 */
export function behindBeam(beam: number, bearing: number) {
  return turn(beam - bearing);
}

/** Phosphor brightness of a blip the beam passed `behind` degrees ago. */
export function glow(behind: number) {
  return GLOW_FLOOR + (1 - GLOW_FLOOR) * Math.exp(-behind / PERSISTENCE);
}

/** Size multiplier: a blip blooms as the beam hits it, then settles. */
export function bloom(behind: number) {
  return 1 + 0.7 * Math.exp(-behind / BLOOM);
}

/**
 * The echo ring a new blip sends out each time the beam paints it: it grows
 * and fades over the first stretch of beam travel, then is gone until the
 * next pass.
 */
export function echo(behind: number): { scale: number; opacity: number } {
  if (behind >= ECHO) return { scale: 1, opacity: 0 };
  const p = behind / ECHO;
  return { scale: 1 + 3.2 * p, opacity: 0.9 * (1 - p) * (1 - p) };
}

/**
 * Did the beam cross a bearing between two frames? `behind` climbs as the
 * beam moves away and drops back to near zero when it comes round, so a
 * crossing is a large drop. A small drop is only the bearing itself moving
 * (a deadline changed), not a pass of the beam.
 */
export function crossed(before: number | undefined, after: number) {
  return before !== undefined && before - after > 180;
}

/** Ease the beam's speed (degrees per second) toward a target, with no jump. */
export function easeSpeed(speed: number, target: number, dt: number) {
  return speed + (target - speed) * (1 - Math.exp(-dt / SPIN_UP));
}

/** Degrees per second for a revolution that takes `period` seconds. */
export function speedFor(period: number) {
  return 360 / period;
}
