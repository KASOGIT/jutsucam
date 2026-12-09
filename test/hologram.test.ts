import { describe, expect, it } from "vitest";
import { bandPhase, createHologramController, edgeBand } from "../src/core/hologram";
import { autoEndMs } from "../src/core/fireball";

describe("createHologramController", () => {
  const at = (steps: [Parameters<ReturnType<typeof createHologramController>["update"]>[0], number][]) => {
    const c = createHologramController();
    return steps.map(([state, t]) => c.update(state, t));
  };

  it("is off and runs no model when idle", () => {
    expect(at([["IDLE", 0]])[0]).toEqual({ level: 0, segmenter: false, face: false });
  });

  it("forms over the 1 s charge", () => {
    const [a, b, c] = at([["CHARGING", 1000], ["CHARGING", 1500], ["CHARGING", 2000]]);
    expect(a.level).toBe(0);
    expect(b.level).toBeCloseTo(0.5, 6);
    expect(c.level).toBe(1);
    expect(a).toMatchObject({ segmenter: true, face: true });
  });

  it("stays full through VANISH and VANISHED", () => {
    const steps = at([["VANISH", 0], ["VANISH", 2400], ["VANISHED", 2500], ["VANISHED", 60_000]]);
    for (const s of steps) expect(s).toEqual({ level: 1, segmenter: true, face: true });
  });

  it("fades out over the first 300 ms of REAPPEAR, then stops the models", () => {
    const [a, b, c, d] = at([["REAPPEAR", 0], ["REAPPEAR", 150], ["REAPPEAR", 300], ["REAPPEAR", 1900]]);
    expect(a.level).toBe(1);
    expect(b.level).toBeCloseTo(0.5, 6);
    expect(c).toEqual({ level: 0, segmenter: false, face: false });
    expect(d).toEqual({ level: 0, segmenter: false, face: false });
  });

  it("starts over when cast again", () => {
    const [, , again] = at([["VANISHED", 0], ["IDLE", 100], ["CHARGING", 200]]);
    expect(again.level).toBe(0);
  });
});

describe("autoEndMs", () => {
  it("keeps the hologram until a gesture ends it", () => {
    expect(autoEndMs("hologram")).toBeNull();
  });
});

describe("bandPhase", () => {
  it("drifts slowly, once every 8 s, from 0 up to but never reaching 1", () => {
    expect(bandPhase(0)).toBe(0);
    expect(bandPhase(2000)).toBeCloseTo(0.25, 6);
    expect(bandPhase(10000)).toBeCloseTo(0.25, 6);
    expect(bandPhase(7999)).toBeLessThan(1);
    expect(bandPhase(8000)).toBe(0);
  });
});

describe("edgeBand", () => {
  const W = 64;
  const H = 64;
  const R = 20;
  const disc = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) disc[y * W + x] = Math.hypot(x - 32, y - 32) <= R ? 1 : 0;
  const at = (band: Float32Array, x: number, y: number) => band[y * W + x];

  it("is empty deep inside and far outside the person", () => {
    const band = edgeBand(disc, W, H, 1);
    expect(at(band, 32, 32)).toBe(0);
    expect(at(band, 0, 0)).toBe(0);
    expect(at(band, 32, 32 - R - 8)).toBe(0);
  });

  it("lights every pixel touching the outline", () => {
    const band = edgeBand(disc, W, H, 1);
    expect(at(band, 32, 32 - R - 1)).toBeGreaterThan(0);
    expect(at(band, 32 + R + 1, 32)).toBeGreaterThan(0);
    expect(at(band, 32 - R - 1, 32)).toBeGreaterThan(0);
  });

  it("reaches out by uneven spikes, so the outline is jagged", () => {
    const band = edgeBand(disc, W, H, 1);
    let lit = 0;
    let dark = 0;
    for (let a = 0; a < 360; a += 3) {
      const x = Math.round(32 + (R + 3) * Math.cos((a * Math.PI) / 180));
      const y = Math.round(32 + (R + 3) * Math.sin((a * Math.PI) / 180));
      if (at(band, x, y) > 0) lit++;
      else dark++;
    }
    expect(lit).toBeGreaterThan(5);
    expect(dark).toBeGreaterThan(5);
  });

  it("stays between 0 and 1, is the same for the same seed and moves with the seed", () => {
    const a = edgeBand(disc, W, H, 1);
    for (const v of a) expect(v >= 0 && v <= 1).toBe(true);
    expect(edgeBand(disc, W, H, 1)).toEqual(a);
    expect(edgeBand(disc, W, H, 2)).not.toEqual(a);
  });

  it("does not light the frame border where the person is cut off by it", () => {
    const bottom = new Float32Array(W * H);
    for (let y = H / 2; y < H; y++) for (let x = 16; x < 48; x++) bottom[y * W + x] = 1;
    const band = edgeBand(bottom, W, H, 1);
    expect(at(band, 32, H - 1)).toBe(0);
    expect(at(band, 32, H / 2)).toBeGreaterThan(0);
    expect(at(band, 16, H - 1)).toBeGreaterThan(0);
  });

  it("reuses the output buffer when it fits", () => {
    const out = new Float32Array(W * H);
    expect(edgeBand(disc, W, H, 1, out)).toBe(out);
  });

  it("lights nothing on an empty or a full mask", () => {
    expect(edgeBand(new Float32Array(W * H), W, H, 1).every((v) => v === 0)).toBe(true);
    expect(edgeBand(new Float32Array(W * H).fill(1), W, H, 1).every((v) => v === 0)).toBe(true);
  });
});
