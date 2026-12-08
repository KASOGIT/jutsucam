import { describe, expect, it } from "vitest";
import { plateFits, revealPlan } from "../src/core/reveal";

const effect = (vanish: number, segmenter: boolean) => ({ face: false, segmenter, glow: 0, vanish, sinceVanishMs: null, morph: 0, flare: 0, atmosphere: 0, lightning: null });

describe("revealPlan", () => {
  it("shows the frame when vanish is 0", () => {
    expect(revealPlan(effect(0, false), true, true)).toBe("frame");
  });
  it("shows the frame without a plate, whatever the vanish", () => {
    expect(revealPlan(effect(0.5, true), false, true)).toBe("frame");
    expect(revealPlan(effect(1, false), false, true)).toBe("frame");
  });
  it("shows the plate alone at vanish 1, even with no segmenter", () => {
    expect(revealPlan(effect(1, false), true, false)).toBe("plate");
  });
  it("blends while the segmenter runs and is ready", () => {
    expect(revealPlan(effect(0.01, true), true, true)).toBe("blend");
    expect(revealPlan(effect(0.99, true), true, true)).toBe("blend");
  });
  it("shows the frame mid-vanish when the segmenter is not ready", () => {
    expect(revealPlan(effect(0.5, true), true, false)).toBe("frame");
  });
  it("shows the frame mid-vanish when the segmenter is gated off", () => {
    expect(revealPlan(effect(0.5, false), true, true)).toBe("frame");
  });
});

describe("plateFits", () => {
  it("accepts the same size and a scaled size with the same aspect", () => {
    expect(plateFits({ width: 1280, height: 720 }, 1280, 720)).toBe(true);
    expect(plateFits({ width: 640, height: 360 }, 1280, 720)).toBe(true);
  });
  it("rejects another aspect ratio", () => {
    expect(plateFits({ width: 640, height: 480 }, 1280, 720)).toBe(false);
  });
  it("tolerates a 1% aspect difference and rejects 2%", () => {
    expect(plateFits({ width: 1280, height: 713 }, 1280, 720)).toBe(true);
    expect(plateFits({ width: 1280, height: 705 }, 1280, 720)).toBe(false);
  });
});
