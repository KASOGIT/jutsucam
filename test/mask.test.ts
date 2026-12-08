import { describe, expect, it } from "vitest";
import { maskToAlpha } from "../src/core/mask";

describe("maskToAlpha", () => {
  it("writes each confidence as the alpha byte of a black RGBA pixel", () => {
    expect(Array.from(maskToAlpha(new Float32Array([0, 1, 0.5])))).toEqual([0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 128]);
  });

  it("clamps confidences outside 0..1", () => {
    expect(Array.from(maskToAlpha(new Float32Array([-0.2, 1.3])))).toEqual([0, 0, 0, 0, 0, 0, 0, 255]);
  });

  it("returns an empty buffer for an empty mask", () => {
    expect(maskToAlpha(new Float32Array(0)).length).toBe(0);
  });

  it("reuses a buffer of the right size and replaces its content", () => {
    const out = new Uint8ClampedArray([9, 9, 9, 9]);
    expect(maskToAlpha(new Float32Array([1]), out)).toBe(out);
    expect(Array.from(out)).toEqual([0, 0, 0, 255]);
  });

  it("allocates a new buffer when the given one has the wrong size", () => {
    const out = new Uint8ClampedArray(4);
    const result = maskToAlpha(new Float32Array([1, 0]), out);
    expect(result).not.toBe(out);
    expect(result.length).toBe(8);
  });
});
