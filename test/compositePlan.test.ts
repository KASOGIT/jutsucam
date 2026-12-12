import { describe, expect, it } from "vitest";
import { compositePlan } from "../src/core/compositePlan";

// A frame where the GPU matte could draw the person: everything set for it.
const ready = { gl: true, matte: true, backdrop: "person", overlay: false, sprites: 0, transport: "frame", emissive: false, fire: 0, vortex: false, bolt: 0, reveal: false, holo: false, dust: false, log: false, reaper: "off", clones: false } as const;

describe("compositePlan", () => {
  it("leaves from the 2D canvas without GL, sprites or not", () => {
    expect(compositePlan({ ...ready, gl: false, transport: "buffer" })).toEqual({ output: "2d", base: "scene", layers: ["base"], flipY: false });
    expect(compositePlan({ ...ready, gl: false, sprites: 5 })).toEqual({ output: "2d", base: "scene", layers: ["base"], flipY: false });
  });

  it("leaves from GL with the base alone when no sprite is queued", () => {
    expect(compositePlan({ ...ready, backdrop: "none" })).toEqual({ output: "gl", base: "scene", layers: ["base"], flipY: false });
  });

  it("draws the sprites over the base from one sprite up", () => {
    expect(compositePlan({ ...ready, sprites: 1 }).layers).toEqual(["base", "sprites"]);
    expect(compositePlan({ ...ready, sprites: 5 }).layers).toEqual(["base", "sprites"]);
  });

  it("flips Y for the buffer exit only, so readPixels rows arrive top-down", () => {
    expect(compositePlan({ ...ready, sprites: 5, transport: "buffer" }).flipY).toBe(true);
    expect(compositePlan({ ...ready, sprites: 5 }).flipY).toBe(false);
  });

  it("composites the person over the picture in GL on a quiet person frame", () => {
    expect(compositePlan(ready)).toEqual({ output: "gl", base: "person", layers: ["base"], flipY: false });
    expect(compositePlan({ ...ready, sprites: 5, transport: "buffer" })).toEqual({ output: "gl", base: "person", layers: ["base", "sprites"], flipY: true });
  });

  it("keeps the 2D scene as the base whenever the matte cannot draw it alone", () => {
    expect(compositePlan({ ...ready, overlay: true }).base).toBe("scene");
    expect(compositePlan({ ...ready, matte: false }).base).toBe("scene");
    for (const backdrop of ["picture", "raw", "none"] as const) expect(compositePlan({ ...ready, backdrop }).base).toBe("scene");
  });

  it("adds the bloom between the base and the sprites on frames that drew glow", () => {
    expect(compositePlan({ ...ready, emissive: true }).layers).toEqual(["base", "bloom"]);
    expect(compositePlan({ ...ready, emissive: true, sprites: 3 }).layers).toEqual(["base", "bloom", "sprites"]);
    expect(compositePlan({ ...ready, emissive: true, overlay: true, backdrop: "none" }).layers).toEqual(["base", "bloom"]);
  });

  it("draws no bloom without GL or without glow", () => {
    expect(compositePlan({ ...ready, gl: false, emissive: true }).layers).toEqual(["base"]);
    expect(compositePlan({ ...ready, sprites: 3 }).layers).toEqual(["base", "sprites"]);
  });

  it("draws the fire over the base, under the bloom and the sprites", () => {
    expect(compositePlan({ ...ready, fire: 1 }).layers).toEqual(["base", "fire"]);
    expect(compositePlan({ ...ready, fire: 14, emissive: true, sprites: 3 }).layers).toEqual(["base", "fire", "bloom", "sprites"]);
    expect(compositePlan({ ...ready, fire: 0, sprites: 3 }).layers).toEqual(["base", "sprites"]);
  });

  it("has no fire layer without GL", () => {
    expect(compositePlan({ ...ready, gl: false, fire: 4 }).layers).toEqual(["base"]);
  });

  it("draws the vortex on the base, under the fire, bloom and sprites", () => {
    expect(compositePlan({ ...ready, vortex: true }).layers).toEqual(["base", "vortex"]);
    expect(compositePlan({ ...ready, vortex: true, fire: 2, emissive: true, sprites: 1 }).layers).toEqual(["base", "vortex", "fire", "bloom", "sprites"]);
    expect(compositePlan({ ...ready, gl: false, vortex: true }).layers).toEqual(["base"]);
  });
  it("puts the blade's bolts after the fire and before the bloom", () => {
    expect(compositePlan({ ...ready, bolt: 3 }).layers).toEqual(["base", "bolt"]);
  });

  it("puts the crow reveal right on the scene base, which it reads", () => {
    const plan = compositePlan({ ...ready, reveal: true, bolt: 2, sprites: 4 });
    expect(plan.layers).toEqual(["base", "reveal", "bolt", "sprites"]);
    expect(plan.base).toBe("scene");
    expect(compositePlan({ ...ready, vortex: true, fire: 1, bolt: 3, emissive: true, sprites: 1 }).layers).toEqual(["base", "vortex", "fire", "bolt", "bloom", "sprites"]);
    expect(compositePlan({ ...ready, gl: false, bolt: 3 }).layers).toEqual(["base"]);
  });

  it("puts the clones right on either base, before the other layers", () => {
    const on = compositePlan({ ...ready, clones: true, sprites: 4, emissive: true });
    expect(on.layers).toEqual(["base", "clones", "bloom", "sprites"]);
    expect(on.base).toBe("person");
    expect(compositePlan({ ...ready, backdrop: "none", clones: true }).layers).toEqual(["base", "clones"]);
    // During the cast the overlay is on: the clones sit on the scene base.
    const cast = compositePlan({ ...ready, overlay: true, clones: true });
    expect(cast.layers).toEqual(["base", "clones"]);
    expect(cast.base).toBe("scene");
    expect(compositePlan({ ...ready, gl: false, clones: true }).layers).toEqual(["base"]);
  });

  it("blends the reaper night over either base and forces the scene base once the oni shows", () => {
    const night = compositePlan({ ...ready, reaper: "night", sprites: 3 });
    expect(night.layers).toEqual(["base", "reaper", "sprites"]);
    expect(night.base).toBe("person");
    const oni = compositePlan({ ...ready, reaper: "oni", bolt: 20 });
    expect(oni.layers).toEqual(["base", "reaper", "bolt"]);
    expect(oni.base).toBe("scene");
    expect(compositePlan({ ...ready, reaper: "oni", log: true, vortex: true }).layers).toEqual(["base", "log", "reaper", "vortex"]);
    expect(compositePlan({ ...ready, reaper: "off" }).layers).toEqual(["base"]);
    expect(compositePlan({ ...ready, gl: false, reaper: "oni" }).layers).toEqual(["base"]);
  });

  it("blends the substitution log over either base, after the dust cube and before the vortex", () => {
    const plan = compositePlan({ ...ready, log: true, sprites: 12 });
    expect(plan.layers).toEqual(["base", "log", "sprites"]);
    expect(plan.base).toBe("person");
    expect(compositePlan({ ...ready, backdrop: "none", log: true }).base).toBe("scene");
    expect(compositePlan({ ...ready, log: true, dust: true, vortex: true }).layers).toEqual(["base", "dust", "log", "vortex"]);
    expect(compositePlan({ ...ready, gl: false, log: true }).layers).toEqual(["base"]);
  });

  it("puts the dust cube right on the scene base, after the hologram and before the vortex", () => {
    const plan = compositePlan({ ...ready, dust: true, emissive: true, bolt: 12 });
    expect(plan.layers).toEqual(["base", "dust", "bolt", "bloom"]);
    expect(plan.base).toBe("scene");
    expect(compositePlan({ ...ready, dust: true, holo: true, vortex: true }).layers).toEqual(["base", "holo", "dust", "vortex"]);
    expect(compositePlan({ ...ready, gl: false, dust: true }).layers).toEqual(["base"]);
  });

  it("puts the hologram right on the scene base, after the reveal and before the vortex", () => {
    const plan = compositePlan({ ...ready, holo: true, emissive: true, sprites: 2 });
    expect(plan.layers).toEqual(["base", "holo", "bloom", "sprites"]);
    expect(plan.base).toBe("scene");
    expect(compositePlan({ ...ready, holo: true, reveal: true, vortex: true }).layers).toEqual(["base", "reveal", "holo", "vortex"]);
    expect(compositePlan({ ...ready, gl: false, holo: true }).layers).toEqual(["base"]);
  });
});
