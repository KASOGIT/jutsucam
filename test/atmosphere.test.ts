import { describe, expect, it } from "vitest";
import { shockCenter, shockRing } from "../src/core/atmosphere";

describe("shockCenter", () => {
  it("sits between the eyes in pixels", () => {
    const c = shockCenter([{ x: 0.4, y: 0.3 }, { x: 0.6, y: 0.4 }], 1280, 720);
    expect(c.x).toBeCloseTo(640);
    expect(c.y).toBeCloseTo(252);
  });

  it("falls back to the frame center with no eyes", () => {
    expect(shockCenter([], 1280, 720)).toEqual({ x: 640, y: 360 });
  });
});

describe("shockRing", () => {
  const c = { x: 320, y: 180 };

  it("starts at the center, opaque", () => {
    const r = shockRing(0, c, 1280, 720);
    expect([r.x, r.y, r.radius, r.alpha]).toEqual([320, 180, 0, 1]);
  });

  it("reaches the farthest frame corner at the end, faded out", () => {
    const r = shockRing(1, c, 1280, 720);
    expect(r.radius).toBeCloseTo(Math.hypot(1280 - 320, 720 - 180));
    expect(r.alpha).toBe(0);
  });

  it("grows, fades and thins as it travels; width scales with the height", () => {
    const a = shockRing(0.25, c, 1280, 720);
    const b = shockRing(0.75, c, 1280, 720);
    expect(b.radius).toBeGreaterThan(a.radius);
    expect(b.alpha).toBeLessThan(a.alpha);
    expect(b.width).toBeLessThan(a.width);
    expect(a.width).toBeGreaterThan(0);
    expect(shockRing(0.25, c, 1280, 360).width).toBeCloseTo(a.width / 2);
  });
});
