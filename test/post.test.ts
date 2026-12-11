import { describe, expect, it } from "vitest";
import { bloomLevels, emissiveSize, grainAmplitude, levels, smoothLevels } from "../src/core/post";

const grey = (values: number[]) => new Uint8ClampedArray(values.flatMap((v) => [v, v, v, 255]));

describe("emissiveSize", () => {
  it("is half the frame, rounded up", () => {
    expect(emissiveSize(1280, 720)).toEqual({ width: 640, height: 360 });
    expect(emissiveSize(641, 361)).toEqual({ width: 321, height: 181 });
    expect(emissiveSize(1, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe("bloomLevels", () => {
  it("halves four times, rounding up", () => {
    expect(bloomLevels(640, 360)).toEqual([
      { width: 320, height: 180 },
      { width: 160, height: 90 },
      { width: 80, height: 45 },
      { width: 40, height: 23 },
    ]);
  });

  it("never goes below 1 x 1", () => {
    expect(bloomLevels(3, 1)).toEqual([
      { width: 2, height: 1 },
      { width: 1, height: 1 },
      { width: 1, height: 1 },
      { width: 1, height: 1 },
    ]);
  });
});

describe("grainAmplitude", () => {
  it("gives the uniform half-width with that standard deviation", () => {
    expect(grainAmplitude(2 / 255)).toBeCloseTo((2 * Math.sqrt(3)) / 255, 10);
    expect(grainAmplitude(0)).toBe(0);
  });
});

describe("levels", () => {
  it("clamps a flat grey image to the widest allowed range", () => {
    // Black and white both 0.5: black clamps down to 0.2, white up to 0.7.
    expect(levels(grey(new Array(100).fill(128)))).toEqual({ black: 0.2, white: 0.7 });
  });

  it("takes the 2nd and 98th luma percentiles", () => {
    // 100 pixels from 0 to 99 / 255 then nothing brighter: 2nd percentile 2, 98th 97 (clamped up to 0.7).
    const ramp = grey(Array.from({ length: 100 }, (_, i) => i));
    expect(levels(ramp).black).toBeCloseTo(2 / 255, 5);
    expect(levels(ramp).white).toBe(0.7);
    // Half black, half white: the full range.
    expect(levels(grey([...new Array(50).fill(0), ...new Array(50).fill(255)]))).toEqual({ black: 0, white: 1 });
  });

  it("reads luma with Rec. 601 weights", () => {
    // Pure green is 0.587: all pixels there, so black clamps to 0.2 and white is 0.7.
    const green = new Uint8ClampedArray(new Array(100).fill([0, 255, 0, 255]).flat());
    expect(levels(green)).toEqual({ black: 0.2, white: 0.7 });
    // Pure blue, 0.114, sits inside the black clamp.
    const blue = new Uint8ClampedArray(new Array(100).fill([0, 0, 255, 255]).flat());
    expect(levels(blue).black).toBeCloseTo(Math.round(0.114 * 255) / 255, 5);
  });

  it("gives the identity for an empty image", () => {
    expect(levels(new Uint8ClampedArray(0))).toEqual({ black: 0, white: 1 });
  });
});

describe("smoothLevels", () => {
  it("moves 10 % of the way each frame", () => {
    const next = smoothLevels({ black: 0, white: 1 }, { black: 0.2, white: 0.7 });
    expect(next.black).toBeCloseTo(0.02, 10);
    expect(next.white).toBeCloseTo(0.97, 10);
  });

  it("stays put when already there", () => {
    expect(smoothLevels({ black: 0.1, white: 0.8 }, { black: 0.1, white: 0.8 })).toEqual({ black: 0.1, white: 0.8 });
  });
});
