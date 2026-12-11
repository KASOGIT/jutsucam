import { describe, expect, it } from "vitest";
import { guidedCoefficients, guidedUpsample, lumaOf } from "../src/core/guidedMask";

const alphaAt = (rgba: Uint8ClampedArray, width: number, x: number, y: number) => rgba[(y * width + x) * 4 + 3] / 255;
const filled = (n: number, v: number) => new Float32Array(n).fill(v);

describe("lumaOf", () => {
  it("weighs red, green and blue as Rec. 601", () => {
    const luma = lumaOf(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 0, 255, 0, 255]));
    expect(luma[0]).toBeCloseTo(1, 5);
    expect(luma[1]).toBe(0);
    expect(luma[2]).toBeCloseTo(0.587, 5);
  });
});

describe("guidedCoefficients", () => {
  it("gives A 0 and B the mask on a flat image", () => {
    const coef = guidedCoefficients(filled(64, 0.3), filled(64, 0.5), 8, 8);
    for (let i = 0; i < 64; i++) {
      expect(coef[i * 4]).toBeCloseTo(0, 5);
      expect(coef[i * 4 + 1]).toBeCloseTo(0.3, 5);
    }
  });
});

describe("guidedUpsample", () => {
  const luma = Float32Array.from({ length: 64 }, (_, i) => (i % 8) / 7);

  it("keeps an empty mask empty and a full mask full", () => {
    const empty = guidedUpsample(guidedCoefficients(filled(64, 0), luma, 8, 8), 8, 8, luma, 8, 8);
    const full = guidedUpsample(guidedCoefficients(filled(64, 1), luma, 8, 8), 8, 8, luma, 8, 8);
    for (let i = 0; i < 64; i++) {
      expect(empty[i * 4 + 3]).toBe(0);
      expect(full[i * 4 + 3]).toBe(255);
      expect(full[i * 4]).toBe(255);
    }
  });

  it("moves a soft mask edge onto the luma edge", () => {
    const width = 16;
    const height = 4;
    // Ramp from 1 at column 3 to 0 at column 10: plain upscaling crosses 0.5 at column 6.5.
    const mask = Float32Array.from({ length: width * height }, (_, i) => Math.min(1, Math.max(0, 1 - ((i % width) - 3) / 7)));
    const step = Float32Array.from({ length: width * height }, (_, i) => (i % width < 8 ? 1 : 0));
    const out = guidedUpsample(guidedCoefficients(mask, step, width, height), width, height, step, width, height);
    const a7 = alphaAt(out, width, 7, 1);
    const a8 = alphaAt(out, width, 8, 1);
    expect(a7).toBeGreaterThan(0.5);
    expect(a8).toBeLessThan(0.5);
    expect(a7 - a8).toBeGreaterThan(0.3);
  });

  it("keeps a flat field flat when scaling 2 x 2 coefficients to 4 x 4", () => {
    const coef = guidedCoefficients(filled(4, 0.6), filled(4, 0.4), 2, 2);
    const out = guidedUpsample(coef, 2, 2, filled(16, 0.4), 4, 4);
    expect(out.length).toBe(64);
    for (let i = 0; i < 16; i++) expect(out[i * 4 + 3]).toBe(Math.round(0.6 * 255));
  });

  it("works on a 1 x 1 mask", () => {
    const out = guidedUpsample(guidedCoefficients(filled(1, 0.7), filled(1, 0.2), 1, 1), 1, 1, filled(1, 0.2), 1, 1);
    // Within one level: 0.7 * 255 is 178.5, and Uint8ClampedArray rounds ties to even.
    expect(Math.abs(out[3] - 0.7 * 255)).toBeLessThanOrEqual(1);
  });

  it("never grows the matte more than one mask pixel past the mask", () => {
    const width = 16;
    const height = 4;
    // Person on the left of column 8; the room on the right is textured at about the person's luma.
    const mask = Float32Array.from({ length: width * height }, (_, i) => (i % width < 8 ? 1 : 0));
    const luma = Float32Array.from({ length: width * height }, (_, i) => (i % width < 8 ? 0.5 : (i % 2 ? 0.45 : 0.6)));
    const out = guidedUpsample(guidedCoefficients(mask, luma, width, height), width, height, luma, width, height);
    for (let y = 0; y < height; y++) for (let x = 9; x < width; x++) expect(alphaAt(out, width, x, y)).toBe(0);
  });

  it("samples the coefficients at the fine pixel centres", () => {
    // Radius 0: A is 0 and B is the mask itself, 0 then 1.
    const coef = guidedCoefficients(Float32Array.from([0, 1]), filled(2, 0.5), 2, 1, 0);
    const out = guidedUpsample(coef, 2, 1, filled(4, 0.5), 4, 1);
    // Fine centres fall at coarse x -0.25 (clamped to 0), 0.25, 0.75 and 1.25 (clamped to 1).
    expect([out[3], out[7], out[11], out[15]]).toEqual([0, Math.round(0.25 * 255), Math.round(0.75 * 255), 255]);
  });

  it("keeps the person whole more than one mask pixel inside the mask", () => {
    const width = 16;
    const height = 4;
    // Person on the left of column 8, in a strongly textured shirt; the room is flat.
    const mask = Float32Array.from({ length: width * height }, (_, i) => (i % width < 8 ? 1 : 0));
    const luma = Float32Array.from({ length: width * height }, (_, i) => (i % width < 8 ? (i % 2 ? 0.1 : 0.9) : 0.5));
    const out = guidedUpsample(guidedCoefficients(mask, luma, width, height), width, height, luma, width, height);
    for (let y = 0; y < height; y++) for (let x = 0; x < 7; x++) expect(alphaAt(out, width, x, y)).toBe(1);
  });

  it("follows a diagonal mask edge without a staircase", () => {
    // A hard edge at slope 1/2 (half a mask pixel right per row) on a flat image, scaled 5x: where the
    // matte reaches 0.9, 0.5 and 0.1 should move about half a fine pixel per fine row, never a whole
    // mask pixel at once.
    const width = 16;
    const height = 16;
    const scale = 5;
    const mask = Float32Array.from({ length: width * height }, (_, i) => (i % width < Math.floor(i / width) / 2 + 4 ? 1 : 0));
    const out = guidedUpsample(guidedCoefficients(mask, filled(width * height, 0.5), width, height), width, height, filled(width * height * scale * scale, 0.5), width * scale, height * scale);
    const crossing = (y: number, level: number) => {
      let x = 0;
      while (alphaAt(out, width * scale, x, y) >= level) x++;
      return x;
    };
    for (const level of [0.9, 0.5, 0.1]) {
      for (let y = 15; y < 65; y++) expect(Math.abs(crossing(y + 1, level) - crossing(y, level)), `level ${level} row ${y}`).toBeLessThanOrEqual(2);
    }
  });
});
