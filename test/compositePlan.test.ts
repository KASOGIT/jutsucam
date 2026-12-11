import { describe, expect, it } from "vitest";
import { compositePlan } from "../src/core/compositePlan";

describe("compositePlan", () => {
  it("leaves from the 2D canvas without GL, sprites or not", () => {
    expect(compositePlan({ gl: false, sprites: 0, transport: "buffer" })).toEqual({ output: "2d", layers: ["base"], flipY: false });
    expect(compositePlan({ gl: false, sprites: 5, transport: "frame" })).toEqual({ output: "2d", layers: ["base"], flipY: false });
  });

  it("leaves from GL with the base alone when no sprite is queued", () => {
    expect(compositePlan({ gl: true, sprites: 0, transport: "frame" })).toEqual({ output: "gl", layers: ["base"], flipY: false });
  });

  it("draws the sprites over the base from one sprite up", () => {
    expect(compositePlan({ gl: true, sprites: 1, transport: "frame" }).layers).toEqual(["base", "sprites"]);
    expect(compositePlan({ gl: true, sprites: 5, transport: "frame" }).layers).toEqual(["base", "sprites"]);
  });

  it("flips Y for the buffer exit only, so readPixels rows arrive top-down", () => {
    expect(compositePlan({ gl: true, sprites: 5, transport: "buffer" }).flipY).toBe(true);
    expect(compositePlan({ gl: true, sprites: 5, transport: "frame" }).flipY).toBe(false);
  });
});
