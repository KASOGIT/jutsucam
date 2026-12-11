import { describe, expect, it } from "vitest";
import { bladeBolt, boltLife, boltSlot, faceLight, forward, strikeBolt, strikeLife } from "../src/core/boltShape";

const anchor = { x: 100, y: 200, r: 20 };
const up = { x: 0, y: -1 };
const angleTo = (v: { x: number; y: number }, w: { x: number; y: number }) =>
  Math.acos(Math.max(-1, Math.min(1, (v.x * w.x + v.y * w.y) / (Math.hypot(v.x, v.y) * Math.hypot(w.x, w.y)))));

describe("boltSlot", () => {
  it("keeps a slot's seed for its 200 ms life, then reseeds", () => {
    expect(boltSlot(0, 0, 7)).toEqual({ seed: 7, age: 0 });
    expect(boltSlot(0, 150, 7)).toEqual({ seed: 7, age: 150 });
    expect(boltSlot(0, 200, 7)).toEqual({ seed: 12, age: 0 });
  });
  it("offsets each slot by 40 ms", () => {
    expect(boltSlot(1, 170, 7)).toEqual({ seed: 13, age: 10 });
    expect(boltSlot(4, 0, 7)).toEqual({ seed: 11, age: 160 });
  });
});

describe("boltLife", () => {
  it("grows from the hand over the first 60 ms at full alpha", () => {
    expect(boltLife(0)).toEqual({ reach: 0, alpha: 1 });
    expect(boltLife(30)).toEqual({ reach: 0.5, alpha: 1 });
    expect(boltLife(60)).toEqual({ reach: 1, alpha: 1 });
  });
  it("then fades out linearly by 200 ms", () => {
    expect(boltLife(130).alpha).toBeCloseTo(0.5);
    expect(boltLife(200).alpha).toBe(0);
    expect(boltLife(260)).toEqual({ reach: 1, alpha: 0 });
  });
});

describe("bladeBolt", () => {
  it("runs 17 points from the anchor to an unmoved tip 2 to 4 hand sizes out, within 1 rad of forward", () => {
    for (let seed = 0; seed < 100; seed++) {
      const { main } = bladeBolt(anchor, up, 1, seed);
      expect(main.points).toHaveLength(17);
      expect(main.points[0]).toEqual({ x: 100, y: 200 });
      const tip = { x: main.points[16].x - 100, y: main.points[16].y - 200 };
      const len = Math.hypot(tip.x, tip.y);
      expect(len).toBeGreaterThanOrEqual(40);
      expect(len).toBeLessThanOrEqual(80);
      expect(angleTo(tip, up)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });
  it("is half as long at zero power", () => {
    for (let seed = 0; seed < 20; seed++) {
      const { main } = bladeBolt(anchor, up, 0, seed);
      const len = Math.hypot(main.points[16].x - 100, main.points[16].y - 200);
      expect(len).toBeGreaterThanOrEqual(20);
      expect(len).toBeLessThanOrEqual(40);
    }
  });
  it("leans forward on average", () => {
    let sx = 0, sy = 0;
    for (let seed = 0; seed < 300; seed++) {
      const { main } = bladeBolt(anchor, { x: 1, y: 0 }, 1, seed);
      const t = main.points[16];
      const l = Math.hypot(t.x - 100, t.y - 200);
      sx += (t.x - 100) / l;
      sy += (t.y - 200) / l;
    }
    expect(Math.abs(Math.atan2(sy, sx))).toBeLessThan(0.15);
  });
  it("is jagged, but never strays past the summed displacement bound", () => {
    let jagged = 0;
    for (let seed = 0; seed < 50; seed++) {
      const { main } = bladeBolt(anchor, up, 1, seed);
      const a = main.points[0], b = main.points[16];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const off = main.points.map((p) => Math.abs(((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / len));
      expect(Math.max(...off)).toBeLessThanOrEqual(0.22 * len * (1 + 0.5 + 0.25 + 0.125) + 1e-9);
      if (Math.max(...off) > 0.03 * len) jagged++;
    }
    expect(jagged).toBeGreaterThan(45);
  });
  it("tapers from 0.07 hand sizes to 0.3 of that at the tip", () => {
    const { main } = bladeBolt(anchor, up, 1, 3);
    expect(main.widths).toHaveLength(17);
    expect(main.widths[0]).toBeCloseTo(1.4);
    expect(main.widths[8]).toBeCloseTo(0.91);
    expect(main.widths[16]).toBeCloseTo(0.42);
  });
  it("keeps its shape for a seed and changes with it", () => {
    expect(bladeBolt(anchor, up, 1, 9)).toEqual(bladeBolt(anchor, up, 1, 9));
    expect(bladeBolt(anchor, up, 1, 9).main.points[16]).not.toEqual(bladeBolt(anchor, up, 1, 10).main.points[16]);
  });
  it("forks up to twice from points 4 to 12, turned 0.4 to 0.9 rad, 0.35 of the length, at half the width", () => {
    let forks = 0;
    for (let seed = 0; seed < 100; seed++) {
      const { main, branches } = bladeBolt(anchor, up, 1, seed);
      expect(branches.length).toBeLessThanOrEqual(2);
      const mainVec = { x: main.points[16].x - 100, y: main.points[16].y - 200 };
      const mainLen = Math.hypot(mainVec.x, mainVec.y);
      for (const b of branches) {
        forks++;
        expect(b.points).toHaveLength(9);
        const k = main.points.findIndex((p) => p.x === b.points[0].x && p.y === b.points[0].y);
        expect(k).toBeGreaterThanOrEqual(4);
        expect(k).toBeLessThanOrEqual(12);
        const v = { x: b.points[8].x - b.points[0].x, y: b.points[8].y - b.points[0].y };
        expect(Math.hypot(v.x, v.y)).toBeCloseTo(0.35 * mainLen);
        const turn = angleTo(v, mainVec);
        expect(turn).toBeGreaterThanOrEqual(0.4 - 1e-9);
        expect(turn).toBeLessThanOrEqual(0.9 + 1e-9);
        expect(b.widths[0]).toBeCloseTo(0.5 * main.widths[k]);
        expect(b.widths[8]).toBeCloseTo(0.3 * b.widths[0]);
      }
    }
    expect(forks).toBeGreaterThan(50);
  });
});

describe("forward", () => {
  it("points from the face to the hand", () => {
    const f = forward({ x: 0, y: 0 }, { x: 3, y: 4 });
    expect(f.x).toBeCloseTo(0.6);
    expect(f.y).toBeCloseTo(0.8);
  });
  it("points up with no face, or when face and hand coincide", () => {
    expect(forward(null, { x: 3, y: 4 })).toEqual({ x: 0, y: -1 });
    expect(forward({ x: 3, y: 4 }, { x: 3, y: 4 })).toEqual({ x: 0, y: -1 });
  });
});

describe("faceLight", () => {
  const hand = { x: 100, y: 100, r: 20 };
  it("lights the face, weaker as the hand is farther, gone at 10 hand sizes", () => {
    expect(faceLight(hand, { x: 100, y: 0, r: 50 }, 1)).toEqual({ x: 100, y: 0, radius: 80, intensity: 0.25 });
    expect(faceLight(hand, { x: 100, y: -100, r: 50 }, 1).intensity).toBe(0);
    expect(faceLight(hand, { x: 100, y: -300, r: 50 }, 1).intensity).toBe(0);
  });
  it("scales with power", () => {
    expect(faceLight(hand, { x: 100, y: 100, r: 50 }, 0.5).intensity).toBeCloseTo(0.25);
  });
});

describe("strikeBolt", () => {
  const hand = { x: 100, y: 200, r: 20 };
  it("runs 65 points from the anchor to the frame edge along the throw", () => {
    const right = strikeBolt(hand, { x: 1, y: 0 }, 400, 300, 5).main;
    expect(right.points).toHaveLength(65);
    expect(right.points[0]).toEqual({ x: 100, y: 200 });
    expect(right.points[64].x).toBeCloseTo(400);
    expect(right.points[64].y).toBeCloseTo(200);
    const up = strikeBolt(hand, { x: 0, y: -1 }, 400, 300, 5).main.points[64];
    expect(up.x).toBeCloseTo(100);
    expect(up.y).toBeCloseTo(0);
    const slant = strikeBolt(hand, { x: 0.6, y: -0.8 }, 400, 300, 5).main.points[64];
    expect(slant.x).toBeCloseTo(250);
    expect(slant.y).toBeCloseTo(0);
  });
  it("measures from the frame edge when the hand is just outside it", () => {
    const tip = strikeBolt({ x: 420, y: 200, r: 20 }, { x: -1, y: 0 }, 400, 300, 5).main.points[64];
    expect(tip.x).toBeCloseTo(0);
    const out = strikeBolt({ x: 420, y: 200, r: 20 }, { x: 1, y: 0 }, 400, 300, 5).main;
    expect(Math.hypot(out.points[64].x - 420, out.points[64].y - 200)).toBeGreaterThan(1);
  });
  it("tapers from 0.12 hand sizes to 0.3 of that", () => {
    const { main } = strikeBolt(hand, { x: 1, y: 0 }, 400, 300, 5);
    expect(main.widths[0]).toBeCloseTo(2.4);
    expect(main.widths[64]).toBeCloseTo(0.72);
  });
  it("forks up to 4 times from points 8 to 56, 0.25 of the length, turned 0.3 to 0.8 rad, at half the width", () => {
    let forks = 0;
    for (let seed = 0; seed < 50; seed++) {
      const { main, branches } = strikeBolt(hand, { x: 1, y: 0 }, 400, 300, seed);
      expect(branches.length).toBeLessThanOrEqual(4);
      for (const b of branches) {
        forks++;
        expect(b.points).toHaveLength(17);
        const k = main.points.findIndex((p) => p.x === b.points[0].x && p.y === b.points[0].y);
        expect(k).toBeGreaterThanOrEqual(8);
        expect(k).toBeLessThanOrEqual(56);
        const v = { x: b.points[16].x - b.points[0].x, y: b.points[16].y - b.points[0].y };
        expect(Math.hypot(v.x, v.y)).toBeCloseTo(0.25 * 300);
        const turn = Math.abs(Math.atan2(v.y, v.x));
        expect(turn).toBeGreaterThanOrEqual(0.3 - 1e-9);
        expect(turn).toBeLessThanOrEqual(0.8 + 1e-9);
        expect(b.widths[0]).toBeCloseTo(0.5 * main.widths[k]);
      }
    }
    expect(forks).toBeGreaterThan(50);
  });
});

describe("strikeLife", () => {
  it("grows over 80 ms, holds to 150 ms, fades out by 500 ms", () => {
    expect(strikeLife(0)).toEqual({ reach: 0, alpha: 1 });
    expect(strikeLife(40)).toEqual({ reach: 0.5, alpha: 1 });
    expect(strikeLife(150)).toEqual({ reach: 1, alpha: 1 });
    expect(strikeLife(325).alpha).toBeCloseTo(0.5);
    expect(strikeLife(500).alpha).toBe(0);
    expect(strikeLife(600).alpha).toBe(0);
  });
});
