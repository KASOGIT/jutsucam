import { describe, expect, it } from "vitest";
import { compositeCpu } from "../src/core/compositeCpu";

const frame = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
const plate = new Uint8ClampedArray([200, 201, 202, 255, 100, 101, 102, 255]);

describe("compositeCpu", () => {
  it("outputs the plate when fully vanished, whatever the mask", () => {
    expect(compositeCpu({ frame, plate, mask: new Float32Array([1, 0]), vanish: 1 })).toEqual(plate);
  });

  it("outputs the frame with an empty mask", () => {
    expect(compositeCpu({ frame, plate, mask: new Float32Array([0, 0]), vanish: 0.5 })).toEqual(frame);
  });

  it("outputs the frame when not vanishing", () => {
    expect(compositeCpu({ frame, plate, mask: new Float32Array([1, 1]), vanish: 0 })).toEqual(frame);
  });

  it("blends only masked pixels while vanishing", () => {
    const out = compositeCpu({ frame, plate, mask: new Float32Array([1, 0]), vanish: 0.5 });
    for (let c = 0; c < 3; c++) {
      expect(out[c]).toBeGreaterThan(frame[c]);
      expect(out[c]).toBeLessThan(plate[c]);
    }
    expect(Array.from(out.slice(4))).toEqual([40, 50, 60, 255]);
  });
});
