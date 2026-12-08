import { describe, expect, it } from "vitest";
import { bestSign, letterboxSize, rgbaToBgrChw, signName, TIGER_CLASS, YOLOX_SIZE } from "../src/core/yolox";

describe("letterboxSize", () => {
  it("fits 1280x720 into 416 keeping the aspect ratio, floored like the reference demo", () => {
    expect(letterboxSize(1280, 720)).toEqual({ width: 416, height: 234 });
  });
  it("fits a portrait frame by its height", () => {
    expect(letterboxSize(720, 1280)).toEqual({ width: 234, height: 416 });
  });
  it("floors a fractional side", () => {
    expect(letterboxSize(1366, 768)).toEqual({ width: 416, height: 233 });
  });
  it("keeps a square frame square", () => {
    expect(letterboxSize(640, 640)).toEqual({ width: 416, height: 416 });
  });
});

describe("rgbaToBgrChw", () => {
  it("writes planes in B, G, R order as 0-255 floats and drops alpha", () => {
    const size = 2;
    const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 0, 1, 2, 3, 255]);
    expect(Array.from(rgbaToBgrChw(rgba, size))).toEqual([30, 60, 90, 3, 20, 50, 80, 2, 10, 40, 70, 1]);
  });
  it("sizes the tensor 3 x size x size", () => {
    expect(rgbaToBgrChw(new Uint8ClampedArray(YOLOX_SIZE * YOLOX_SIZE * 4), YOLOX_SIZE).length).toBe(3 * 416 * 416);
  });
});

// Rows of [cx, cy, w, h, objectness, class 0..15].
const row = (obj: number, classes: Record<number, number>) => {
  const r = new Array(21).fill(0);
  r[4] = obj;
  for (const [c, p] of Object.entries(classes)) r[5 + Number(c)] = p;
  return r;
};

describe("bestSign", () => {
  it("picks the class with the highest objectness times class score over all anchors", () => {
    const out = new Float32Array([...row(0.9, { 0: 0.5, 2: 0.6 }), ...row(0.8, { 2: 0.9 }), ...row(1, { 5: 0.7 })]);
    const best = bestSign(out, 3);
    expect(best.classId).toBe(2);
    expect(best.score).toBeCloseTo(0.72);
  });
  it("reports score 0 when every anchor is empty", () => {
    expect(bestSign(new Float32Array(21 * 4), 4).score).toBe(0);
  });
  it("reads the last class column", () => {
    expect(bestSign(new Float32Array(row(1, { 15: 0.4 })), 1)).toEqual({ classId: 15, score: expect.closeTo(0.4) });
  });
});

describe("labels", () => {
  it("maps model classes to labels with the reference demo's +1 offset", () => {
    expect(signName(0)).toBe("Ne(Rat)");
    expect(signName(TIGER_CLASS)).toBe("Tora(Tiger)");
    expect(signName(12)).toBe("Gassho");
  });
});
