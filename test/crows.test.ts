import { describe, expect, it } from "vitest";
import { canSpawnCrows, crowFrame, crowTrail, sampleMaskPoints, spawnCrows, type Crow } from "../src/core/crows";
import { frontPassS } from "../src/core/dissolve";

// Returns the given values in order, then repeats the last one.
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

const crow = (over: Partial<Crow> = {}): Crow => ({
  x0: 100, y0: 200, dx: 1, dy: 0, speed: 600, delay: 0, size: 30, phase: 0, rise: 320, ...over,
});

describe("sampleMaskPoints", () => {
  it("returns no point when no pixel reaches 0.5", () => {
    expect(sampleMaskPoints(new Float32Array([0, 0.49, 0.2, 0]), 2, 2, 10, seq(0.5))).toEqual([]);
  });

  it("returns no point for an empty mask or a count of 0", () => {
    expect(sampleMaskPoints(new Float32Array(0), 0, 0, 10, seq(0.5))).toEqual([]);
    expect(sampleMaskPoints(new Float32Array([1, 1, 1, 1]), 2, 2, 0, seq(0.5))).toEqual([]);
  });

  it("returns pixel centers in normalized coordinates, picked among pixels at 0.5 or more", () => {
    // 4x2 mask: person pixels at (1,0) with 0.5 and (2,1) with 1.
    const mask = new Float32Array([0, 0.5, 0, 0, 0, 0, 1, 0]);
    expect(sampleMaskPoints(mask, 4, 2, 3, seq(0, 0.99, 0.5))).toEqual([
      { x: 0.375, y: 0.25 },
      { x: 0.625, y: 0.75 },
      { x: 0.625, y: 0.75 },
    ]);
  });
});

describe("spawnCrows", () => {
  it("returns no crow without points", () => {
    expect(spawnCrows([], 1280, 720, seq(0.5))).toEqual([]);
  });

  it("starts each crow on its point in pixels", () => {
    const [a, b] = spawnCrows([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }], 1280, 720, seq(0));
    expect([a.x0, a.y0, b.x0, b.y0]).toEqual([320, 360, 960, 360]);
  });

  it("aims away from the centroid with an upward bias of 0.5, as a unit vector in pixels", () => {
    // Centroid at (640, 360): left crow points left, right crow points right, both tilted up.
    const [a, b] = spawnCrows([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }], 1280, 720, seq(0));
    const n = Math.hypot(1, 0.5);
    expect(a.dx).toBeCloseTo(-1 / n);
    expect(a.dy).toBeCloseTo(-0.5 / n);
    expect(b.dx).toBeCloseTo(1 / n);
    expect(b.dy).toBeCloseTo(-0.5 / n);
  });

  it("measures the direction in pixels, not in normalized units, on a 16:9 frame", () => {
    // Offsets of 0.25 normalized on both axes are 320 px across and 180 px down.
    const [, b] = spawnCrows([{ x: 0.25, y: 0.25 }, { x: 0.75, y: 0.75 }], 1280, 720, seq(0));
    const ux = 320 / Math.hypot(320, 180);
    const uy = 180 / Math.hypot(320, 180) - 0.5;
    expect(b.dx).toBeCloseTo(ux / Math.hypot(ux, uy));
    expect(b.dy).toBeCloseTo(uy / Math.hypot(ux, uy));
  });

  it("flies a crow on the centroid straight up", () => {
    const [c] = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(0));
    expect(c.dx).toBeCloseTo(0);
    expect(c.dy).toBeCloseTo(-1);
  });

  it("draws speed, delay, size and phase from the random source, in that order, within their ranges", () => {
    const low = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(0))[0];
    [0.6 * 1280, 0, 18, 0].forEach((v, i) => expect([low.speed, low.delay, low.size, low.phase][i]).toBeCloseTo(v));
    const mixed = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(1, 0.5, 0, 0.25))[0];
    [1.4 * 1280, 0.2, 18, 0.25].forEach((v, i) => expect([mixed.speed, mixed.delay, mixed.size, mixed.phase][i]).toBeCloseTo(v));
  });

  it("takes each crow's delay from the given delays, in point order", () => {
    const [a, b] = spawnCrows([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }], 1280, 720, seq(0.5), [0, 0.57]);
    expect([a.delay, b.delay]).toEqual([0, 0.57]);
  });

  it("still draws speed, size and phase from the random source when delays are given", () => {
    const [c] = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(1, 0, 0.25), [0.3]);
    expect([c.speed, c.size, c.phase, c.delay]).toEqual([1.4 * 1280, 18, 0.25, 0.3]);
  });

  it("scales the size to the frame height (18 to 42 px at 720p) and the rise to the width", () => {
    const c = spawnCrows([{ x: 0.5, y: 0.5 }], 640, 360, seq(1))[0];
    expect(c.size).toBeCloseTo(21);
    expect(c.rise).toBeCloseTo(0.25 * 640);
  });
});

describe("crowFrame", () => {
  it("hides the crow before its delay and once its 0.4 flight span is over", () => {
    expect(crowFrame(crow({ delay: 0.2 }), 0.2, false)).toBeNull();
    expect(crowFrame(crow({ delay: 0.2 }), 0.1, false)).toBeNull();
    expect(crowFrame(crow({ delay: 0.2 }), 0.601, false)).toBeNull();
    expect(crowFrame(crow({ delay: 0.2 }), 0.59, false)).not.toBeNull();
  });

  it("moves along its direction by speed * local and rises (y decreases) by rise * local^2", () => {
    // s 0.2 with delay 0: local 0.5.
    const f = crowFrame(crow(), 0.2, false)!;
    expect(f.x).toBeCloseTo(100 + 600 * 0.5);
    expect(f.y).toBeCloseTo(200 - 320 * 0.25);
  });

  it("fades in over the first 15% of its flight and out over the last 30%", () => {
    expect(crowFrame(crow(), 0.4 * 0.075, false)!.alpha).toBeCloseTo(0.5);
    expect(crowFrame(crow(), 0.4 * 0.5, false)!.alpha).toBe(1);
    expect(crowFrame(crow(), 0.4 * 0.85, false)!.alpha).toBeCloseTo(0.5);
  });

  it("grows from 0.6x to 1.2x its size over the flight", () => {
    expect(crowFrame(crow(), 0.4 * 0.5, false)!.size).toBeCloseTo(30 * 0.9);
  });

  it("faces its velocity: forward plus the climb", () => {
    // At local 0.5: velocity (600, -320) per flight.
    expect(crowFrame(crow(), 0.2, false)!.heading).toBeCloseTo(Math.atan2(-320, 600));
  });

  it("turns around when the flight plays backward, so crows fly head first", () => {
    expect(crowFrame(crow(), 0.2, true)!.heading).toBeCloseTo(Math.atan2(-320, 600) + Math.PI);
    const forward = crowFrame(crow(), 0.3, false)!;
    const backward = crowFrame(crow(), 0.3, true)!;
    expect([backward.x, backward.y, backward.alpha, backward.size]).toEqual([forward.x, forward.y, forward.alpha, forward.size]);
  });

  it("cycles 4 flap frames 6 times per flight, offset by the phase", () => {
    // local 0.5: 3 flaps done, frame 0; a phase of 0.25 shifts it by one frame.
    expect(crowFrame(crow(), 0.2, false)!.frame).toBe(0);
    expect(crowFrame(crow({ phase: 0.25 }), 0.2, false)!.frame).toBe(1);
    // local 0.6: 3.6 flaps, 0.6 of a cycle is frame 2.
    expect(crowFrame(crow(), 0.4 * 0.6, false)!.frame).toBe(2);
  });
});

describe("crows born on the dissolve front", () => {
  it("leaves no crow in the air at the end of the phase, even the last one born", () => {
    const last = crow({ delay: frontPassS(1) });
    expect(crowFrame(last, 0.999, false)).toBeNull();
    expect(crowFrame(last, frontPassS(1) + 0.01, false)).not.toBeNull();
  });
});

describe("canSpawnCrows", () => {
  it("spawns in VANISH only in the first 10% of the flight", () => {
    expect(canSpawnCrows(0, false)).toBe(true);
    expect(canSpawnCrows(0.1, false)).toBe(true);
    expect(canSpawnCrows(0.11, false)).toBe(false);
  });

  it("spawns in REAPPEAR only in the first 10% of the backward flight", () => {
    expect(canSpawnCrows(1, true)).toBe(true);
    expect(canSpawnCrows(0.9, true)).toBe(true);
    expect(canSpawnCrows(0.89, true)).toBe(false);
  });
});

describe("crowTrail", () => {
  it("draws two fading copies behind the crow, then the crow, at 0.012 flight steps", () => {
    const c = crow();
    const trail = crowTrail(c, 0.3, false);
    expect(trail).toHaveLength(3);
    const at = (s: number) => crowFrame(c, s, false)!;
    expect(trail[0]).toEqual({ ...at(0.3 - 0.024), alpha: at(0.3 - 0.024).alpha * 0.15 });
    expect(trail[1]).toEqual({ ...at(0.3 - 0.012), alpha: at(0.3 - 0.012).alpha * 0.35 });
    expect(trail[2]).toEqual(at(0.3));
  });

  it("puts the copies at a later flight time when the flight plays backward, where the crow just was", () => {
    const c = crow();
    const trail = crowTrail(c, 0.3, true);
    expect(trail[0].x).toBeCloseTo(crowFrame(c, 0.324, true)!.x);
    expect(trail[1].x).toBeCloseTo(crowFrame(c, 0.312, true)!.x);
    expect(trail[2]).toEqual(crowFrame(c, 0.3, true));
  });

  it("drops copies outside the flight and returns nothing for a hidden crow", () => {
    // delay 0: s 0.02 and its first copy at 0.008 are in flight, the second copy at -0.004 is not.
    expect(crowTrail(crow(), 0.02, false)).toHaveLength(2);
    // s 0.41: the crow has landed but both copies (0.386, 0.398) are still in flight.
    expect(crowTrail(crow(), 0.41, false)).toEqual([]);
    // Backward, just before the delay: the crow is hidden, its copies at 0.202 and 0.214 are not.
    expect(crowTrail(crow({ delay: 0.2 }), 0.19, true)).toEqual([]);
  });
});
