import { describe, expect, it } from "vitest";
import { atlasCell, ATLAS_COLUMNS, CROW_GUTTER, crowBackOutline, crowFrontOutline, crowOutline, wingPose, type Point } from "../src/core/crowShape";

const all = (o: { body: Point[]; wings: Point[][] }) => [...o.body, ...o.wings.flat()];
const extent = (pts: Point[], k: "x" | "y") => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
// A 256 px cell with a 16 px gutter: shapes stay within 0.5 - 16/256 of the centre.
const LIMIT = 0.5 - 16 / 256;

describe("atlasCell", () => {
  it("lays cells out row by row, in a 5-column grid for the 19 cells", () => {
    expect(ATLAS_COLUMNS).toBe(5);
    expect(atlasCell(18, 5)).toEqual({ col: 3, row: 3 });
    expect(atlasCell(0, 4)).toEqual({ col: 0, row: 0 });
    expect(atlasCell(3, 4)).toEqual({ col: 3, row: 0 });
    expect(atlasCell(4, 4)).toEqual({ col: 0, row: 1 });
    expect(atlasCell(9, 4)).toEqual({ col: 1, row: 2 });
    expect(atlasCell(15, 4)).toEqual({ col: 3, row: 3 });
  });
});

describe("wingPose", () => {
  it("spreads the wings fully at frame 0 and folds them to at most 0.7 on the upstroke, frames 4 to 6", () => {
    expect(wingPose(0).reach).toBe(1);
    for (const f of [4, 5, 6]) expect(wingPose(f).reach).toBeLessThanOrEqual(0.7);
  });

  it("keeps every reach of the 8 frames in (0, 1] and repeats after 8", () => {
    for (let f = 0; f < 8; f++) {
      expect(wingPose(f).reach).toBeGreaterThan(0);
      expect(wingPose(f).reach).toBeLessThanOrEqual(1);
    }
    expect(wingPose(9)).toEqual(wingPose(1));
  });
});

describe("crowOutline", () => {
  it("is the gutter that stays empty: 16 px of a 256 px cell", () => {
    expect(CROW_GUTTER).toBe(16 / 256);
  });

  it("keeps every point of every frame inside the gutter", () => {
    for (let f = 0; f < 8; f++) {
      expect(crowOutline(wingPose(f)).body.length).toBeGreaterThan(2);
      for (const p of all(crowOutline(wingPose(f)))) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(LIMIT + 1e-9);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(LIMIT + 1e-9);
      }
    }
  });

  it("spans twice the body length with the wings fully spread", () => {
    const o = crowOutline(wingPose(0));
    expect(extent(o.wings.flat(), "y") / extent(o.body, "x")).toBeCloseTo(2);
  });

  it("spans less on the upstroke than at frame 0", () => {
    expect(extent(crowOutline(wingPose(5)).wings.flat(), "y")).toBeLessThan(extent(crowOutline(wingPose(0)).wings.flat(), "y"));
  });

  it("draws one wing on each side of the body, mirrored across it", () => {
    const [a, b] = crowOutline(wingPose(2)).wings;
    expect(a.length).toBeGreaterThan(2);
    expect(b).toHaveLength(a.length);
    expect(Math.max(...a.map((p) => p.y))).toBeLessThanOrEqual(1e-9);
    expect(Math.min(...b.map((p) => p.y))).toBeGreaterThanOrEqual(-1e-9);
    a.forEach((p, i) => expect([b[i].x, b[i].y]).toEqual([p.x, -p.y + 0]));
  });
});

describe("crowFrontOutline", () => {
  it("keeps every point of the 4 front frames inside the gutter, mirrored left to right", () => {
    for (let f = 0; f < 4; f++) {
      const o = crowFrontOutline(f);
      expect(o.body.length).toBeGreaterThan(2);
      expect(o.wings[0].length).toBeGreaterThan(2);
      for (const p of all(o)) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(LIMIT + 1e-9);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(LIMIT + 1e-9);
      }
      const [a, b] = o.wings;
      a.forEach((p, i) => expect([b[i].x + 0, b[i].y]).toEqual([-p.x + 0, p.y]));
    }
  });

  it("raises the wingtips at frame 0 and lowers them at frame 2", () => {
    const tipY = (f: number) => crowFrontOutline(f).wings[0].reduce((t, p) => (p.x < t.x ? p : t)).y;
    expect(tipY(0)).toBeLessThan(0);
    expect(tipY(2)).toBeGreaterThan(0);
  });
});

describe("crowBackOutline", () => {
  it("keeps the front wings, inside the gutter, with a tail fanned below the body", () => {
    const front = crowFrontOutline(0);
    const frontLow = Math.max(...front.body.map((p) => p.y));
    for (let f = 0; f < 4; f++) {
      const o = crowBackOutline(f);
      expect(o.wings).toEqual(crowFrontOutline(f).wings);
      for (const p of all(o)) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(LIMIT + 1e-9);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(LIMIT + 1e-9);
      }
      expect(Math.max(...o.body.map((p) => p.y))).toBeGreaterThan(frontLow * 1.2);
    }
  });
});
