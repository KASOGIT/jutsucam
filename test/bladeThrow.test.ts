import { describe, expect, it } from "vitest";
import { createThrowCharge, pointingDir, throwSparks } from "../src/core/bladeThrow";

// A right hand pointing up: the index out, the other three fingers curled back toward the wrist.
const hand = (tip8 = { x: 0.5, y: 0.4 }, curled = true) => {
  const h = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8 }));
  h[0] = { x: 0.5, y: 0.9 };
  h[5] = { x: 0.5, y: 0.7 };
  h[6] = { x: 0.5, y: 0.6 };
  h[8] = tip8;
  for (const [pip, tip, x] of [[10, 12, 0.55], [14, 16, 0.6], [18, 20, 0.65]] as const) {
    h[pip] = { x, y: 0.6 };
    h[tip] = curled ? { x, y: 0.72 } : { x, y: 0.4 };
  }
  return h;
};

describe("pointingDir", () => {
  it("points from the index knuckle to its tip, in canvas pixels", () => {
    expect(pointingDir(hand(), 1000, 500)).toEqual({ x: 0, y: -1 });
    const d = pointingDir(hand({ x: 0.7, y: 0.5 }), 1000, 500)!;
    expect(d.x).toBeCloseTo(0.894, 3);
    expect(d.y).toBeCloseTo(-0.447, 3);
  });
  it("is null for an open hand", () => {
    expect(pointingDir(hand(undefined, false), 1000, 500)).toBeNull();
  });
  it("is null when the index is curled too", () => {
    expect(pointingDir(hand({ x: 0.5, y: 0.65 }), 1000, 500)).toBeNull();
  });
});

describe("createThrowCharge", () => {
  const up = { x: 0, y: -1 };
  // Readings every 50 ms from `from` to `to` included; returns the last one.
  const hold = (c: ReturnType<typeof createThrowCharge>, dir: { x: number; y: number } | null, from: number, to: number) => {
    let last = c.update(dir, from);
    for (let t = from + 50; t <= to; t += 50) last = c.update(dir, t);
    return last;
  };
  it("charges over 1500 ms of pointing, then throws and drops the charge", () => {
    const c = createThrowCharge();
    expect(c.update(up, 0)).toEqual({ charge: 0, fired: null });
    expect(hold(c, up, 50, 750)).toEqual({ charge: 0.5, fired: null });
    const shot = hold(c, up, 800, 1500);
    expect(shot.charge).toBe(0);
    expect(shot.fired).toEqual(up);
  });
  it("keeps the charge over a gap up to 150 ms, drops it past that", () => {
    const c = createThrowCharge();
    hold(c, up, 0, 600);
    expect(c.update(null, 700).charge).toBeCloseTo(0.4);
    expect(c.update(up, 750).charge).toBe(0.5);
    c.update(null, 800);
    expect(c.update(null, 901)).toEqual({ charge: 0, fired: null });
    expect(c.update(up, 950)).toEqual({ charge: 0, fired: null });
  });
  it("waits 1000 ms after a throw, then charges again while still pointing", () => {
    const c = createThrowCharge();
    hold(c, up, 0, 1500);
    expect(hold(c, up, 1550, 2450)).toEqual({ charge: 0, fired: null });
    expect(c.update(up, 2500)).toEqual({ charge: 0, fired: null });
    expect(hold(c, up, 2550, 3250).charge).toBe(0.5);
    expect(hold(c, up, 3300, 4000).fired).toEqual(up);
  });
  it("throws along the eased direction", () => {
    const c = createThrowCharge();
    hold(c, { x: 1, y: 0 }, 0, 1450);
    const shot = c.update({ x: 0, y: -1 }, 1500).fired!;
    // 30% of the way from (1, 0) toward (0, -1) is (0.7, -0.3), normalised.
    expect(shot.x).toBeCloseTo(0.7 / Math.hypot(0.7, 0.3));
    expect(shot.y).toBeCloseTo(-0.3 / Math.hypot(0.7, 0.3));
  });
  it("starts over after reset", () => {
    const c = createThrowCharge();
    hold(c, up, 0, 1000);
    c.reset();
    expect(c.update(up, 1050)).toEqual({ charge: 0, fired: null });
  });
});

describe("throwSparks", () => {
  it("throws 24 sparks from the anchor within 0.35 rad of the throw, 0.6 to 1.2 hand-scaled speed", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const sparks = throwSparks({ x: 10, y: 20, r: 50 }, { x: 1, y: 0 }, 24, rand);
    expect(sparks).toHaveLength(24);
    for (const s of sparks) {
      expect(s.x0).toBe(10);
      expect(s.y0).toBe(20);
      expect(Math.abs(Math.atan2(s.vy, s.vx))).toBeLessThanOrEqual(0.35 + 1e-9);
      const speed = Math.hypot(s.vx, s.vy);
      expect(speed).toBeGreaterThanOrEqual(0.3 - 1e-9);
      expect(speed).toBeLessThanOrEqual(0.6 + 1e-9);
    }
  });
});
