import { describe, expect, it } from "vitest";
import { cloudSpots, createHologramController, edgeBand, edgeMorph, HOLO, holoBytes, holoGlitch, holoRainbow, holoSweep, landmarkBox, smoothBox } from "../src/core/hologram";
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

describe("smoothBox", () => {
  const a = { x0: 0, y0: 0, x1: 1, y1: 1 };
  const b = { x0: 0.4, y0: 0.8, x1: 0.6, y1: 0.2 };
  it("takes the new box when there is no previous one", () => {
    expect(smoothBox(null, b, 0.25)).toEqual(b);
  });
  it("moves each side a share k of the way to the new box", () => {
    const m = smoothBox(a, b, 0.25);
    expect(m.x0).toBeCloseTo(0.1, 9);
    expect(m.y0).toBeCloseTo(0.2, 9);
    expect(m.x1).toBeCloseTo(0.9, 9);
    expect(m.y1).toBeCloseTo(0.8, 9);
  });
  it("holds with k 0 and jumps with k 1", () => {
    expect(smoothBox(a, b, 0)).toEqual(a);
    expect(smoothBox(a, b, 1)).toEqual(b);
  });
});

describe("landmarkBox", () => {
  it("bounds the points", () => {
    expect(landmarkBox([{ x: 0.5, y: 0.2 }, { x: 0.3, y: 0.6 }, { x: 0.4, y: 0.4 }])).toEqual({ x0: 0.3, y0: 0.2, x1: 0.5, y1: 0.6 });
  });
  it("is null with no points", () => {
    expect(landmarkBox([])).toBeNull();
  });
});

describe("cloudSpots", () => {
  it("puts one cloud on the chest to one side and one lower on the other, sized to the face", () => {
    // Face 100 px wide (0.4 to 0.5 of 1000), chin at 0.3 of 1000.
    const [chest, low] = cloudSpots({ x0: 0.4, y0: 0.1, x1: 0.5, y1: 0.3 }, 1000, 1000);
    expect(chest.x).toBeCloseTo(450 + 90, 6);
    expect(chest.y).toBeCloseTo(300 + 110, 6);
    expect(chest.size).toBeCloseTo(90, 6);
    expect(low.x).toBeCloseTo(450 - 110, 6);
    expect(low.y).toBeCloseTo(300 + 240, 6);
    expect(low.size).toBeCloseTo(80, 6);
  });
  it("scales with the frame width, not its height", () => {
    const [chest] = cloudSpots({ x0: 0.4, y0: 0.1, x1: 0.5, y1: 0.3 }, 2000, 1000);
    expect(chest.size).toBeCloseTo(180, 6);
    expect(chest.y).toBeCloseTo(300 + 220, 6);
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

describe("edgeMorph", () => {
  it("crossfades between consecutive seeds over 1.5 s with a smoothstep", () => {
    expect(edgeMorph(0)).toEqual({ seedA: 0, seedB: 1, k: 0 });
    expect(edgeMorph(375).k).toBeCloseTo(0.15625, 6);
    expect(edgeMorph(750)).toEqual({ seedA: 0, seedB: 1, k: 0.5 });
    expect(edgeMorph(1500)).toEqual({ seedA: 1, seedB: 2, k: 0 });
    expect(edgeMorph(1499.9).k).toBeCloseTo(1, 3);
    expect(edgeMorph(4600).seedA).toBe(3);
  });
});

describe("holoRainbow", () => {
  it("runs red to green to magenta, darkened to 0.8", () => {
    const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4));
    close(holoRainbow(0), [0.8, 0.2, 0.2]);
    close(holoRainbow(1 / (3 * 0.83)), [0.2, 0.8, 0.2]);
    close(holoRainbow(2 / (3 * 0.83)), [0.2, 0.2, 0.8]);
    close(holoRainbow(-1), holoRainbow(0));
    close(holoRainbow(2), holoRainbow(1));
    const [r, g, b] = holoRainbow(1);
    expect(r).toBeGreaterThan(g);
    expect(b).toBeGreaterThan(g);
  });
});

describe("holoSweep", () => {
  it("moves the band from above the frame to below it every 4 s", () => {
    expect(holoSweep(0)).toBeCloseTo(-0.2, 6);
    expect(holoSweep(2000)).toBeCloseTo(0.5, 6);
    expect(holoSweep(3000)).toBeCloseTo(0.85, 6);
    expect(holoSweep(4000)).toBeCloseTo(-0.2, 6);
    expect(holoSweep(6000)).toBeCloseTo(0.5, 6);
  });
});

describe("holoGlitch", () => {
  it("is on only for the first 120 ms of each 2.6 s cycle", () => {
    expect(holoGlitch(0, 1280, 720)).not.toBeNull();
    expect(holoGlitch(119, 1280, 720)).not.toBeNull();
    expect(holoGlitch(120, 1280, 720)).toBeNull();
    expect(holoGlitch(2599, 1280, 720)).toBeNull();
    expect(holoGlitch(2600, 1280, 720)).not.toBeNull();
  });

  it("holds one thin line per cycle, inside its bounds", () => {
    for (let cycle = 0; cycle < 40; cycle++) {
      const g = holoGlitch(cycle * 2600 + 10, 1280, 720)!;
      expect(holoGlitch(cycle * 2600 + 100, 1280, 720)).toEqual(g);
      expect(g.h).toBeCloseTo(0.012 * 720, 6);
      expect(g.y).toBeGreaterThanOrEqual(0.15 * 720);
      expect(g.y).toBeLessThanOrEqual(0.9 * 720);
      expect(Math.abs(g.dx)).toBeGreaterThanOrEqual(0.01 * 1280);
      expect(Math.abs(g.dx)).toBeLessThanOrEqual(0.02 * 1280);
    }
    const sides = new Set(Array.from({ length: 40 }, (_, c) => Math.sign(holoGlitch(c * 2600, 1280, 720)!.dx)));
    expect(sides).toEqual(new Set([-1, 1]));
    expect(holoGlitch(0, 1280, 720)!.y).not.toBe(holoGlitch(2600, 1280, 720)!.y);
  });
});

describe("holoBytes", () => {
  it("packs confidence and the two bands as RGBA8", () => {
    const out = holoBytes(new Float32Array([0, 0.5, 1]), new Float32Array([1, 0, 0.25]), new Float32Array([0, 1, 0.75]));
    expect([...out]).toEqual([0, 255, 0, 255, 128, 0, 255, 255, 255, 64, 191, 255]);
  });

  it("reuses a buffer of the right size", () => {
    const buf = new Uint8Array(4);
    expect(holoBytes(new Float32Array([1]), new Float32Array([0]), new Float32Array([0]), buf)).toBe(buf);
  });
});

describe("HOLO", () => {
  it("holds the look's constants", () => {
    expect(HOLO).toEqual({
      dim: 0.6, dimColor: [14 / 255, 18 / 255, 50 / 255], trace: 0.15, green: [60 / 255, 1, 140 / 255], tint: 0.12,
      colour: 0.4, colourFrom: 0.3, scan: 0.1, scanPeriod: 1 / 240, sweep: 0.12, sweepWidth: 0.04, rim: 0.5, rimReach: 0.006,
    });
  });
});
