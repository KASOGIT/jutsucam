import { describe, expect, it } from "vitest";
import { BOLT_COUNT, lightningBolts, lightningFrame, lightningOrigins } from "../src/core/lightning";

const W = 1280;
const H = 720;
const onEdge = (p: { x: number; y: number }) => Math.min(Math.abs(p.x), Math.abs(p.x - W), Math.abs(p.y), Math.abs(p.y - H)) < 1;
const inside = (p: { x: number; y: number }) => p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H;

describe("lightningOrigins", () => {
  it("starts at each eye in pixels", () => {
    const o = lightningOrigins([{ x: 0.4, y: 0.3 }, { x: 0.6, y: 0.3 }], W, H);
    expect(o.length).toBe(2);
    expect(o[0].x).toBeCloseTo(512);
    expect(o[0].y).toBeCloseTo(216);
    expect(o[1].x).toBeCloseTo(768);
  });

  it("falls back to the frame center with no eyes", () => {
    expect(lightningOrigins([], W, H)).toEqual([{ x: 640, y: 360 }]);
  });

  it("keeps an eye at or past the frame edge 2% inside it", () => {
    const [a, b] = lightningOrigins([{ x: -0.1, y: 0.5 }, { x: 1, y: 1.2 }], W, H);
    expect(a.x).toBeCloseTo(W * 0.02);
    expect(a.y).toBeCloseTo(360);
    expect(b.x).toBeCloseTo(W * 0.98);
    expect(b.y).toBeCloseTo(H * 0.98);
  });
});

describe("lightningBolts", () => {
  const eyes = [{ x: 500, y: 250 }, { x: 700, y: 250 }];

  it("shoots 8 bolts, split between the eyes, each from its eye to a frame edge", () => {
    const bolts = lightningBolts(eyes, W, H, 1);
    expect(BOLT_COUNT).toBe(8);
    expect(bolts.length).toBe(8);
    expect(bolts.filter((b) => b.main[0].x === 500 && b.main[0].y === 250).length).toBe(4);
    expect(bolts.filter((b) => b.main[0].x === 700 && b.main[0].y === 250).length).toBe(4);
    for (const b of bolts) {
      expect(b.main.length).toBeGreaterThan(10);
      expect(onEdge(b.main.at(-1)!)).toBe(true);
    }
    // Ends land along the edges, not piled into the corners by a clamp.
    const nearCorner = (p: { x: number; y: number }) => Math.min(Math.hypot(p.x, p.y), Math.hypot(W - p.x, p.y), Math.hypot(p.x, H - p.y), Math.hypot(W - p.x, H - p.y)) < 5;
    expect(bolts.filter((b) => nearCorner(b.main.at(-1)!)).length).toBeLessThanOrEqual(1);
  });

  it("spreads the bolts all around, not into one side of the frame", () => {
    const ends = lightningBolts([{ x: 640, y: 360 }], W, H, 3).map((b) => b.main.at(-1)!);
    expect(ends.some((p) => p.x < 640)).toBe(true);
    expect(ends.some((p) => p.x > 640)).toBe(true);
    expect(ends.some((p) => p.y < 360)).toBe(true);
    expect(ends.some((p) => p.y > 360)).toBe(true);
  });

  it("zigzags off the straight line and forks, staying inside the frame", () => {
    const bolts = lightningBolts(eyes, W, H, 2);
    expect(bolts.length).toBe(8);
    for (const b of bolts) {
      const [a, z] = [b.main[0], b.main.at(-1)!];
      const len = Math.hypot(z.x - a.x, z.y - a.y);
      const off = b.main.map((p) => Math.abs((z.x - a.x) * (a.y - p.y) - (a.x - p.x) * (z.y - a.y)) / len);
      expect(Math.max(...off)).toBeGreaterThan(len * 0.01);
      expect(b.branches.length).toBeGreaterThan(0);
      for (const p of [...b.main, ...b.branches.flatMap((br) => br.points)]) expect(inside(p)).toBe(true);
      // Each fork leaves from a point of its bolt, past the eye and before the edge.
      for (const br of b.branches) {
        expect(br.from).toBeGreaterThan(0);
        expect(br.from).toBeLessThan(b.main.length - 1);
        expect(br.points[0]).toEqual(b.main[br.from]);
      }
    }
  });

  it("repeats with the same seed and changes with another", () => {
    expect(lightningBolts(eyes, W, H, 5)).toEqual(lightningBolts(eyes, W, H, 5));
    expect(lightningBolts(eyes, W, H, 6)).not.toEqual(lightningBolts(eyes, W, H, 5));
  });
});

describe("lightningFrame", () => {
  // p is progress over 800 ms.
  const at = (ms: number) => lightningFrame(ms / 800);

  it("races out to the edges in 300 ms at full brightness", () => {
    expect(at(0).reach).toBe(0);
    expect(at(150).reach).toBeCloseTo(0.5);
    expect(at(300).reach).toBe(1);
    expect(at(600).reach).toBe(1);
    expect(at(0).alpha).toBe(1);
    expect(at(299).alpha).toBe(1);
  });

  it("re-strikes every 100 ms after reaching the edges", () => {
    expect(at(100).strike).toBe(0);
    expect(at(299).strike).toBe(0);
    expect(at(300).strike).toBe(1);
    expect(at(399).strike).toBe(1);
    expect(at(400).strike).toBe(2);
  });

  it("fades out by 800 ms", () => {
    expect(at(550).alpha).toBeLessThan(1);
    expect(at(550).alpha).toBeGreaterThan(0);
    expect(at(799).alpha).toBeLessThan(0.05);
    expect(at(800).alpha).toBe(0);
  });
});
