import { describe, expect, it } from "vitest";
import { applyGain, backgroundGain, backgroundGainGrid, createGainGrid, createGainTracker, easeGrid, smoothMask } from "../src/core/plateMatch";

const rgba = (pixels: [number, number, number][]) => new Uint8ClampedArray(pixels.flatMap(([r, g, b]) => [r, g, b, 255]));

describe("smoothMask", () => {
  it("starts from the first mask as is, as a copy", () => {
    const next = new Float32Array([0, 1, 0.5]);
    const out = smoothMask(undefined, next, 0.5);
    expect(Array.from(out)).toEqual([0, 1, 0.5]);
    expect(out).not.toBe(next);
  });

  it("eases a shrinking edge with half of the last mask, in place, but takes a growing edge at once", () => {
    const prev = new Float32Array([0, 1, 1, 0.5]);
    const out = smoothMask(prev, new Float32Array([1, 1, 0, 0.25]), 0.5);
    expect(out).toBe(prev);
    expect(Array.from(out)).toEqual([1, 1, 0.5, 0.375]);
  });

  it("keeps the given share of the last mask", () => {
    expect(Array.from(smoothMask(new Float32Array([1]), new Float32Array([0]), 0.75))).toEqual([0.75]);
  });

  it("starts over when the mask size changes", () => {
    const out = smoothMask(new Float32Array([1, 1]), new Float32Array([0, 0.25, 0]), 0.5);
    expect(Array.from(out)).toEqual([0, 0.25, 0]);
  });
});

describe("backgroundGain", () => {
  it("is the per-channel ratio of live to plate over the background only", () => {
    // Two background pixels (conf < 0.2), one person pixel that must not count.
    // Red sums 120 + 80 over 100 + 50: 4/3, not the mean of the ratios (1.4).
    const frame = rgba([[120, 90, 100], [80, 90, 100], [255, 0, 0]]);
    const plate = rgba([[100, 100, 100], [50, 100, 100], [10, 200, 50]]);
    const g = backgroundGain(frame, plate, new Float32Array([0, 0.1, 0.9]))!;
    expect(g[0]).toBeCloseTo(4 / 3);
    expect(g[1]).toBeCloseTo(0.9);
    expect(g[2]).toBeCloseTo(1);
  });

  it("counts a pixel at confidence 0.2 as person", () => {
    const g = backgroundGain(rgba([[120, 120, 120], [255, 255, 255]]), rgba([[100, 100, 100], [100, 100, 100]]), new Float32Array([0, 0.2]))!;
    expect(g[0]).toBeCloseTo(1.2);
  });

  it("clamps the gain to 0.7-1.4", () => {
    const g = backgroundGain(rgba([[255, 10, 100]]), rgba([[100, 100, 100]]), new Float32Array([0]))!;
    expect(g).toEqual([1.4, 0.7, 1]);
  });

  it("gives 1 for a black plate channel instead of dividing by zero", () => {
    expect(backgroundGain(rgba([[50, 50, 50]]), rgba([[0, 50, 50]]), new Float32Array([0]))).toEqual([1, 1, 1]);
  });

  it("measures nothing when under 5% of the frame is background", () => {
    const n = 100;
    const conf = new Float32Array(n).fill(1);
    conf.fill(0, 0, 4);
    const px = rgba(Array.from({ length: n }, () => [120, 120, 120] as [number, number, number]));
    const plate = rgba(Array.from({ length: n }, () => [100, 100, 100] as [number, number, number]));
    expect(backgroundGain(px, plate, conf)).toBeNull();
    conf.fill(0, 0, 5);
    expect(backgroundGain(px, plate, conf)![0]).toBeCloseTo(1.2);
  });
});

describe("createGainTracker", () => {
  it("starts at no change and keeps its value when nothing is measured", () => {
    const t = createGainTracker();
    expect(t.update(null)).toEqual([1, 1, 1]);
  });

  it("moves a fifth of the way toward each measure", () => {
    const t = createGainTracker();
    const g = t.update([1.5, 0.5, 1]);
    expect(g[0]).toBeCloseTo(1.1);
    expect(g[1]).toBeCloseTo(0.9);
    expect(g[2]).toBeCloseTo(1);
    expect(t.update(null)[0]).toBeCloseTo(1.1);
    expect(t.update([1.5, 0.5, 1])[0]).toBeCloseTo(1.18);
  });

  it("goes back to no change on reset", () => {
    const t = createGainTracker();
    t.update([1.4, 1.4, 1.4]);
    t.reset();
    expect(t.update(null)).toEqual([1, 1, 1]);
  });
});

describe("applyGain", () => {
  it("scales each color channel, rounds, clamps at 255 and keeps alpha", () => {
    const src = new Uint8ClampedArray([100, 200, 10, 128, 0, 255, 51, 255]);
    expect(Array.from(applyGain(src, [1.2, 1.4, 0.5]))).toEqual([120, 255, 5, 128, 0, 255, 26, 255]);
  });

  it("writes into the given buffer", () => {
    const out = new Uint8ClampedArray(4);
    expect(applyGain(new Uint8ClampedArray([10, 10, 10, 255]), [2, 1, 1], out)).toBe(out);
    expect(Array.from(out)).toEqual([20, 10, 10, 255]);
  });
});

// A 4x3 frame: one pixel per cell of the grid.
const grey = (values: number[]) => rgba(values.map((v) => [v, v, v] as [number, number, number]));
const flat = (v: number) => new Array(12).fill(v);

describe("backgroundGainGrid", () => {
  it("measures each of the 4x3 cells on its own", () => {
    const grid = backgroundGainGrid(grey([120, ...flat(100).slice(1)]), grey(flat(100)), new Float32Array(12), 4, 3)!;
    expect(grid.length).toBe(12);
    grid[0].forEach((g) => expect(g).toBeCloseTo(1.2));
    grid[1].forEach((g) => expect(g).toBeCloseTo(1));
  });

  it("gives a cell without enough background the whole-frame gain", () => {
    const confidence = new Float32Array(12);
    confidence[5] = 1;
    const grid = backgroundGainGrid(grey([120, ...flat(100).slice(1)]), grey(flat(100)), confidence, 4, 3)!;
    grid[5].forEach((g) => expect(g).toBeCloseTo(1120 / 1100));
  });

  it("clamps each cell to 0.7 to 1.4", () => {
    const grid = backgroundGainGrid(grey([255, 10, ...flat(100).slice(2)]), grey(flat(100)), new Float32Array(12), 4, 3)!;
    expect(grid[0]).toEqual([1.4, 1.4, 1.4]);
    expect(grid[1]).toEqual([0.7, 0.7, 0.7]);
  });

  it("is null when the whole frame is person", () => {
    expect(backgroundGainGrid(grey(flat(100)), grey(flat(100)), new Float32Array(12).fill(1), 4, 3)).toBeNull();
  });
});

describe("createGainGrid", () => {
  const measure = () => Array.from({ length: 12 }, () => [1.5, 1.5, 1.5] as [number, number, number]);

  it("starts neutral and eases each cell 20% toward each measure", () => {
    const grid = createGainGrid();
    expect(grid.update(null)).toEqual(Array.from({ length: 12 }, () => [1, 1, 1]));
    grid.update(measure())[0].forEach((g) => expect(g).toBeCloseTo(1.1));
  });

  it("takes the first measure after begin whole, then eases again", () => {
    const grid = createGainGrid();
    grid.update(measure());
    grid.begin();
    const fresh = Array.from({ length: 12 }, () => [0.8, 0.8, 0.8] as [number, number, number]);
    expect(grid.update(fresh)).toEqual(fresh);
    grid.update(measure())[0].forEach((g) => expect(g).toBeCloseTo(0.8 + 0.2 * 0.7));
  });

  it("goes back to neutral on reset", () => {
    const grid = createGainGrid();
    grid.update(measure());
    grid.reset();
    expect(grid.update(null)[3]).toEqual([1, 1, 1]);
  });
});

describe("createGainTracker begin", () => {
  it("takes the first measure after begin whole instead of easing from the last vanish's light", () => {
    const tracker = createGainTracker();
    tracker.update([1.4, 1.4, 1.4]);
    tracker.begin();
    expect(tracker.update([0.9, 1, 1.1])).toEqual([0.9, 1, 1.1]);
    tracker.update([1, 1, 1]).forEach((g, c) => expect(g).toBeCloseTo([0.9, 1, 1.1][c] + 0.2 * (1 - [0.9, 1, 1.1][c])));
  });
});

describe("easeGrid", () => {
  it("moves the shown grid toward the target by 1 - exp(-dt / 150 ms)", () => {
    const shown = [[1, 1, 1]] as [number, number, number][];
    easeGrid(shown, [[2, 2, 2]], 150);
    shown[0].forEach((g) => expect(g).toBeCloseTo(1 + (1 - Math.exp(-1))));
    easeGrid(shown, [[0, 0, 0]], 0);
    shown[0].forEach((g) => expect(g).toBeCloseTo(1 + (1 - Math.exp(-1))));
  });
});
