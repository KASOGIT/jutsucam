import { describe, expect, it } from "vitest";
import { createFpsCounter, GLOW_SCALE, irisGlow } from "../src/core/glow";

type P = { x: number; y: number };

// 478 face mesh points: 468 and 473 are the iris centers, 469-472 and 474-477 their rings.
function face(left: P, right: P, ringX: number, ringY: number, rightRing?: number): P[] {
  const points: P[] = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  const iris = (center: number, c: P, ringX: number, ringY: number) => {
    points[center] = c;
    points[center + 1] = { x: c.x + ringX, y: c.y };
    points[center + 2] = { x: c.x, y: c.y + ringY };
    points[center + 3] = { x: c.x - ringX, y: c.y };
    points[center + 4] = { x: c.x, y: c.y - ringY };
  };
  iris(468, left, ringX, ringY);
  iris(473, right, rightRing ?? ringX, rightRing ?? ringY);
  return points;
}

describe("irisGlow", () => {
  it("returns no spot at glow 0", () => {
    expect(irisGlow(face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, 0.01, 0.01), 1000, 1000, 0)).toEqual([]);
  });

  it("returns no spot at a negative glow", () => {
    expect(irisGlow(face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, 0.01, 0.01), 1000, 1000, -0.1)).toEqual([]);
  });

  it("sizes each spot from its own iris ring", () => {
    // Left ring 10 px, right ring 20 px on a 1000 px square.
    const spots = irisGlow(face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, 0.01, 0.01, 0.02), 1000, 1000, 1);
    expect(spots[0].radius).toBeCloseTo(10 * GLOW_SCALE);
    expect(spots[1].radius).toBeCloseTo(20 * GLOW_SCALE);
  });

  it("returns no spot without iris points (fewer than 478 landmarks)", () => {
    expect(irisGlow(face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, 0.01, 0.01).slice(0, 477), 1000, 1000, 1)).toEqual([]);
    expect(irisGlow([], 1000, 1000, 1)).toEqual([]);
  });

  it("places one spot per iris center in pixels, left then right", () => {
    const spots = irisGlow(face({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.25 }, 0.01, 0.01), 1280, 720, 1);
    expect(spots.map(({ x, y }) => [x, y])).toEqual([[320, 360], [960, 180]]);
  });

  it("sizes the spot as GLOW_SCALE times the iris radius in pixels", () => {
    // Ring offsets of 10 px on both axes: iris radius 10.
    const spots = irisGlow(face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, 10 / 1280, 10 / 720), 1280, 720, 1);
    expect(spots[0].radius).toBeCloseTo(10 * GLOW_SCALE);
    expect(spots[1].radius).toBeCloseTo(10 * GLOW_SCALE);
  });

  it("averages the ring distances when the iris is not round", () => {
    const spots = irisGlow(face({ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }, 0.012, 0.008), 1000, 1000, 1);
    expect(spots[0].radius).toBeCloseTo(10 * GLOW_SCALE);
  });

  it("uses the glow as opacity, clamped to 1", () => {
    const f = face({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, 0.01, 0.01);
    expect(irisGlow(f, 1000, 1000, 0.25).map((s) => s.alpha)).toEqual([0.25, 0.25]);
    expect(irisGlow(f, 1000, 1000, 1.5).map((s) => s.alpha)).toEqual([1, 1]);
  });
});

describe("createFpsCounter", () => {
  it("counts one frame on the first tick", () => {
    expect(createFpsCounter().tick(5000)).toBe(1);
  });

  it("counts the frames of the last second at 40 fps", () => {
    const fps = createFpsCounter();
    let last = 0;
    for (let i = 0; i < 120; i++) last = fps.tick(1000 + i * 25);
    expect(last).toBe(40);
  });

  it("drops a frame exactly one second old", () => {
    const fps = createFpsCounter();
    fps.tick(0);
    expect(fps.tick(1000)).toBe(1);
  });

  it("falls back to 1 after a two second gap", () => {
    const fps = createFpsCounter();
    for (let i = 0; i < 10; i++) fps.tick(i * 33);
    expect(fps.tick(3000)).toBe(1);
  });
});
