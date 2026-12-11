import { describe, expect, it } from "vitest";
import { FIRE_RAMP, fireActive, fireColor, fireLight, shockRing, streamBalls } from "../src/core/fireShape";

const off = { face: false, charge: 0, jet: 0, flight: 0, burst: 0, smoke: 0, puffMs: null };

describe("fireColor", () => {
  it("runs deep red, red-orange, orange, yellow, white at the stops", () => {
    expect(fireColor(0)).toEqual([0.25, 0.03, 0]);
    expect(fireColor(0.35)).toEqual([0.9, 0.25, 0.02]);
    expect(fireColor(0.6)).toEqual([1, 0.55, 0.1]);
    expect(fireColor(0.8)).toEqual([1, 0.85, 0.4]);
    expect(fireColor(1)).toEqual([1, 0.98, 0.9]);
  });
  it("interpolates between stops", () => {
    const [r, g, b] = fireColor(0.9);
    expect(r).toBeCloseTo(1);
    expect(g).toBeCloseTo(0.915);
    expect(b).toBeCloseTo(0.65);
  });
  it("clamps outside [0, 1]", () => {
    expect(fireColor(-1)).toEqual([0.25, 0.03, 0]);
    expect(fireColor(2)).toEqual([1, 0.98, 0.9]);
  });
  it("gets brighter as it gets hotter", () => {
    const luma = (t: number) => {
      const [r, g, b] = fireColor(t);
      return 0.299 * r + 0.587 * g + 0.114 * b;
    };
    for (let t = 0; t < 1; t += 0.05) expect(luma(t + 0.05)).toBeGreaterThan(luma(t));
  });
  it("has five stops in order", () => {
    expect(FIRE_RAMP.map(([t]) => t)).toEqual([0, 0.35, 0.6, 0.8, 1]);
  });
});

describe("fireLight", () => {
  it("reaches 4 radii at full strength once the ball is a tenth of the height", () => {
    expect(fireLight({ x: 10, y: 20, r: 72 }, 1, 720)).toEqual({ x: 10, y: 20, radius: 288, intensity: 0.6 });
    expect(fireLight({ x: 10, y: 20, r: 500 }, 0.5, 720).intensity).toBeCloseTo(0.3);
  });
  it("scales with a small ball", () => {
    expect(fireLight({ x: 0, y: 0, r: 36 }, 1, 720).intensity).toBeCloseTo(0.3);
  });
  it("is off at zero alpha or zero radius", () => {
    expect(fireLight({ x: 0, y: 0, r: 72 }, 0, 720).intensity).toBe(0);
    expect(fireLight({ x: 0, y: 0, r: 0 }, 1, 720).intensity).toBe(0);
  });
});

describe("streamBalls", () => {
  const mouth = { x: 100, y: 200, r: 40 };
  const ball = { x: 320, y: 90, r: 80 };
  it("gives 12 balls from the mouth to the jet ball", () => {
    const balls = streamBalls(mouth, ball, 12);
    expect(balls).toHaveLength(12);
    expect(balls[0]).toEqual({ x: 100, y: 200, r: 12 });
    expect(balls[11]).toEqual({ x: 320, y: 90, r: 40 });
  });
  it("puts the middle ones on the line, growing", () => {
    const balls = streamBalls(mouth, ball, 3);
    expect(balls[1]).toEqual({ x: 210, y: 145, r: 26 });
  });
  it("gives one ball at the mouth for n = 1 and none for 0", () => {
    expect(streamBalls(mouth, ball, 1)).toEqual([{ x: 100, y: 200, r: 12 }]);
    expect(streamBalls(mouth, ball, 0)).toEqual([]);
  });
});

describe("shockRing", () => {
  const centre = { x: 5, y: 6, r: 100 };
  it("grows from half the radius to twice it and fades", () => {
    expect(shockRing(centre, 0)).toEqual({ x: 5, y: 6, r: 50, alpha: 1 });
    expect(shockRing(centre, 0.5)).toEqual({ x: 5, y: 6, r: 125, alpha: 0.25 });
    expect(shockRing(centre, 1)).toEqual({ x: 5, y: 6, r: 200, alpha: 0 });
  });
});

describe("fireActive", () => {
  it("is off at rest and after the burst", () => {
    expect(fireActive(off)).toBe(false);
    expect(fireActive({ ...off, jet: 1, flight: 1, burst: 1 })).toBe(false);
  });
  it("counts the charge, the cast, the smoke and the puffs", () => {
    expect(fireActive({ ...off, charge: 0.1 })).toBe(true);
    expect(fireActive({ ...off, jet: 0.2 })).toBe(true);
    expect(fireActive({ ...off, jet: 1, flight: 1, burst: 0.99 })).toBe(true);
    expect(fireActive({ ...off, jet: 1, flight: 1, burst: 1, smoke: 0.5 })).toBe(true);
    expect(fireActive({ ...off, jet: 1, flight: 1, burst: 1, puffMs: 0 })).toBe(true);
  });
});
