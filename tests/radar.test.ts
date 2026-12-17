import { describe, expect, it } from "vitest";
import {
  CRUISE_PERIOD,
  FAST_PERIOD,
  GLOW_FLOOR,
  behindBeam,
  bloom,
  crossed,
  easeSpeed,
  echo,
  glow,
  speedFor,
} from "../lib/radar";

describe("behindBeam", () => {
  it("is zero when the beam is on the bearing and grows as it moves on", () => {
    expect(behindBeam(90, 90)).toBe(0);
    expect(behindBeam(100, 90)).toBe(10);
    expect(behindBeam(270, 90)).toBe(180);
  });

  it("wraps past 12 o'clock: a blip just ahead of the beam is almost a full turn behind", () => {
    expect(behindBeam(5, 350)).toBe(15);
    expect(behindBeam(350, 5)).toBe(345);
    expect(behindBeam(725, 5)).toBe(0);
  });
});

describe("glow", () => {
  it("is brightest at the moment the beam crosses", () => {
    expect(glow(0)).toBe(1);
  });

  it("only ever fades until the next pass, and never below the floor", () => {
    let previous = glow(0);
    for (let behind = 1; behind < 360; behind++) {
      const now = glow(behind);
      expect(now).toBeLessThan(previous);
      expect(now).toBeGreaterThan(GLOW_FLOOR);
      previous = now;
    }
    expect(glow(359)).toBeLessThan(GLOW_FLOOR + 0.02);
  });
});

describe("bloom", () => {
  it("swells a blip as the beam hits it and settles within a quarter turn", () => {
    expect(bloom(0)).toBeCloseTo(1.7);
    expect(bloom(90)).toBeCloseTo(1, 2);
    expect(bloom(10)).toBeLessThan(bloom(0));
  });
});

describe("echo", () => {
  it("starts on the blip, grows and fades, then is gone until the next pass", () => {
    expect(echo(0)).toEqual({ scale: 1, opacity: 0.9 });
    const mid = echo(55);
    expect(mid.scale).toBeGreaterThan(2);
    expect(mid.opacity).toBeLessThan(0.3);
    expect(echo(110).opacity).toBe(0);
    expect(echo(300).opacity).toBe(0);
  });
});

describe("crossed", () => {
  it("is true only when the beam comes round and passes the bearing", () => {
    expect(crossed(357, 2)).toBe(true);
    expect(crossed(100, 104)).toBe(false);
  });

  it("is false on a blip's first frame, so it waits for the beam to find it", () => {
    expect(crossed(undefined, 2)).toBe(false);
  });

  it("ignores a bearing that shifts a little because a deadline changed", () => {
    expect(crossed(120, 110)).toBe(false);
  });
});

describe("beam speed", () => {
  it("turns once per period", () => {
    expect(speedFor(CRUISE_PERIOD)).toBe(60);
    expect(speedFor(FAST_PERIOD)).toBe(150);
  });

  it("eases toward a new speed without jumping or overshooting", () => {
    const fast = speedFor(FAST_PERIOD);
    const cruise = speedFor(CRUISE_PERIOD);
    expect(easeSpeed(fast, cruise, 0)).toBe(fast);
    let speed = fast;
    for (let i = 0; i < 300; i++) {
      const next = easeSpeed(speed, cruise, 1 / 60);
      expect(next).toBeLessThanOrEqual(speed);
      expect(next).toBeGreaterThanOrEqual(cruise);
      speed = next;
    }
    expect(speed).toBeCloseTo(cruise, 0);
  });
});
