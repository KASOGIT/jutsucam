import { describe, expect, it } from "vitest";
import { FEATHER_COUNT, featherFrame, spawnFeathers, type Feather } from "../src/core/feathers";

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};
const feather = (over: Partial<Feather> = {}): Feather => ({
  x0: 100, y0: 200, birthMs: 500, fall: 90, sway: 20, swayPhase: 0, spin: 2, angle0: 0, size: 14, variant: 0, ...over,
});

describe("spawnFeathers", () => {
  it("returns no feather without points", () => {
    expect(spawnFeathers([], [], 1280, 720, seq(0.5))).toEqual([]);
  });

  it("starts each feather on its point in pixels, born at its given time", () => {
    const [a, b] = spawnFeathers([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.25 }], [100, 1400], 1280, 720, seq(0.5));
    expect([a.x0, a.y0, a.birthMs]).toEqual([320, 360, 100]);
    expect([b.x0, b.y0, b.birthMs]).toEqual([960, 180, 1400]);
  });

  it("falls downward and picks one of the two feather shapes", () => {
    for (const r of [0, 0.5, 0.999]) {
      const [f] = spawnFeathers([{ x: 0.5, y: 0.5 }], [0], 1280, 720, seq(r));
      expect(f.fall).toBeGreaterThan(0);
      expect([0, 1]).toContain(f.variant);
    }
  });

  it("scales the fall and the size to the frame height", () => {
    const [big] = spawnFeathers([{ x: 0.5, y: 0.5 }], [0], 1280, 720, seq(0.5));
    const [small] = spawnFeathers([{ x: 0.5, y: 0.5 }], [0], 640, 360, seq(0.5));
    expect(small.fall).toBeCloseTo(big.fall / 2);
    expect(small.size).toBeCloseTo(big.size / 2);
  });

  it("caps the count at 300", () => {
    expect(FEATHER_COUNT).toBe(300);
  });
});

describe("featherFrame", () => {
  it("hides the feather before its birth and after its 2500 ms fall", () => {
    expect(featherFrame(feather(), 499)).toBeNull();
    expect(featherFrame(feather(), 500 + 2500)).toBeNull();
    expect(featherFrame(feather(), 500 + 2499)).not.toBeNull();
  });

  it("starts on its point and falls (y grows) with age", () => {
    const at = (ms: number) => featherFrame(feather(), ms)!;
    expect(at(500.001).y).toBeCloseTo(200, 0);
    expect(at(1000).y).toBeGreaterThan(at(600).y);
    expect(at(2000).y).toBeGreaterThan(at(1000).y);
    // 90 px/s for 1 s, give or take the sway.
    expect(at(1500).y).toBeCloseTo(290, -1);
  });

  it("sways sideways within its sway amplitude", () => {
    for (let ms = 510; ms < 3000; ms += 97) expect(Math.abs(featherFrame(feather(), ms)!.x - 100)).toBeLessThanOrEqual(20 + 1e-9);
  });

  it("tumbles: its heading turns with age", () => {
    expect(featherFrame(feather(), 1500)!.heading).not.toBeCloseTo(featherFrame(feather(), 600)!.heading);
  });

  it("is opaque early and fades to nothing by the end", () => {
    expect(featherFrame(feather(), 800)!.alpha).toBe(1);
    expect(featherFrame(feather(), 500 + 2490)!.alpha).toBeLessThan(0.05);
  });

  it("uses atlas cells 4 and 5, after the 4 crow frames, by its shape", () => {
    expect(featherFrame(feather({ variant: 0 }), 800)!.frame).toBe(4);
    expect(featherFrame(feather({ variant: 1 }), 800)!.frame).toBe(5);
    expect(featherFrame(feather(), 800)!.size).toBe(14);
  });
});
