import { describe, expect, it } from "vitest";
import { blurAlpha, createDissolveLock, dilateMask, dissolveAlpha, dissolveTimes, distanceInside, EMBER, emberAt, eyeReach, frontPassS, genjutsuGrade, maxDepth, noiseField, revealBytes, revealFront, timeAt } from "../src/core/dissolve";

// 5x5 mask, a 3x3 person block in the middle.
const block = () => {
  const m = new Float32Array(25);
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) m[y * 5 + x] = 1;
  return m;
};
const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const alphaAt = (rgba: Uint8ClampedArray, i: number) => rgba[i * 4 + 3];

describe("distanceInside", () => {
  it("gives 0 outside, 1 on the person's ring and 2 at its centre", () => {
    const d = distanceInside(block(), 5, 5);
    expect(d[0]).toBe(0);
    expect(d[1 * 5 + 1]).toBe(1);
    expect(d[1 * 5 + 2]).toBe(1);
    expect(d[2 * 5 + 2]).toBe(2);
  });

  it("measures the L1 distance, so a diagonal neighbour is 2 steps away", () => {
    const m = new Float32Array([0, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(Array.from(distanceInside(m, 3, 3))).toEqual([0, 1, 2, 1, 2, 3, 2, 3, 4]);
  });

  it("treats confidence below 0.5 as background", () => {
    const m = new Float32Array([0.49, 0.5, 0.9]);
    expect(Array.from(distanceInside(m, 3, 1))).toEqual([0, 1, 2]);
  });

  it("never counts the frame border as background", () => {
    // Person fills the bottom two rows: depth grows upward from the background row only.
    const m = new Float32Array([0, 0, 0, 1, 1, 1, 1, 1, 1]);
    expect(Array.from(distanceInside(m, 3, 3))).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
  });

  it("is Infinity everywhere when the mask has no background", () => {
    expect(Array.from(distanceInside(new Float32Array([1, 1, 1, 1]), 2, 2))).toEqual([Infinity, Infinity, Infinity, Infinity]);
  });

  it("reuses the out buffer when it has the right size", () => {
    const out = new Float32Array(25);
    expect(distanceInside(block(), 5, 5, out)).toBe(out);
  });
});

describe("maxDepth", () => {
  it("is the largest finite depth", () => {
    expect(maxDepth(new Float32Array([0, 3, 7, Infinity, 2]))).toBe(7);
  });

  it("is at least 1, for an empty or all-background or all-person mask", () => {
    expect(maxDepth(new Float32Array(0))).toBe(1);
    expect(maxDepth(new Float32Array([0, 0]))).toBe(1);
    expect(maxDepth(new Float32Array([Infinity]))).toBe(1);
  });
});

describe("noiseField", () => {
  it("fills width x height values in [0, 1)", () => {
    const n = noiseField(20, 10, seeded(1));
    expect(n.length).toBe(200);
    expect(Math.min(...n)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...n)).toBeLessThan(1);
  });

  it("is smooth: neighbours differ far less than the full range", () => {
    const n = noiseField(64, 64, seeded(2));
    let worst = 0;
    for (let y = 0; y < 63; y++) {
      for (let x = 0; x < 63; x++) {
        const i = y * 64 + x;
        worst = Math.max(worst, Math.abs(n[i + 1] - n[i]), Math.abs(n[i + 64] - n[i]));
      }
    }
    // 8 px cells: one step moves at most 1/8 of the full range.
    expect(worst).toBeLessThanOrEqual(0.125 + 1e-6);
    expect(worst).toBeGreaterThan(0);
  });

  it("is the same for the same seed", () => {
    const a = noiseField(16, 16, seeded(3));
    expect(a.length).toBe(256);
    expect(a).toEqual(noiseField(16, 16, seeded(3)));
    expect(a).not.toEqual(noiseField(16, 16, seeded(4)));
  });
});

describe("dissolveTimes", () => {
  const flat = (v: number, n: number) => new Float32Array(n).fill(v);

  it("stays in [0, 1]", () => {
    const t = dissolveTimes(new Float32Array([0, 5, 40, 100, Infinity]), 40, new Float32Array([0, 0.99, 0.5, 0.99, 0.99]));
    expect(t.length).toBe(5);
    for (const v of t) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("makes deeper pixels leave later at equal noise", () => {
    const t = dissolveTimes(new Float32Array([1, 10, 20, 39]), 40, flat(0.5, 4));
    expect(t[0]).toBeLessThan(t[1]);
    expect(t[1]).toBeLessThan(t[2]);
    expect(t[2]).toBeLessThan(t[3]);
  });

  it("puts depth at or past the scale in the same latest band", () => {
    const t = dissolveTimes(new Float32Array([40, 80, Infinity]), 40, flat(0.3, 3));
    expect(t[0]).toBeGreaterThan(0.5);
    expect(t[1]).toBe(t[0]);
    expect(t[2]).toBe(t[0]);
  });

  it("depends on the frozen scale, not on the deepest pixel of this frame", () => {
    const a = dissolveTimes(new Float32Array([10, 12]), 40, flat(0.5, 2));
    const b = dissolveTimes(new Float32Array([10, 35]), 40, flat(0.5, 2));
    expect(a[0]).toBeGreaterThan(0);
    expect(a[0]).toBe(b[0]);
  });

  it("lets noise move a pixel by at most 0.25", () => {
    const [lo] = dissolveTimes(new Float32Array([20]), 40, new Float32Array([0]));
    const [hi] = dissolveTimes(new Float32Array([20]), 40, new Float32Array([0.999]));
    expect(hi).toBeGreaterThan(lo);
    expect(hi - lo).toBeLessThanOrEqual(0.25);
  });
});

describe("dissolveTimes with the eyes", () => {
  const flat = (v: number, n: number) => new Float32Array(n).fill(v);
  const eyeAt0 = (width: number, reach: number) => ({ width, points: [{ x: 0, y: 0 }], reach });

  it("gives the pixel on an eye the latest time, 1, whatever its noise", () => {
    for (const n of [0, 0.5, 0.99]) expect(dissolveTimes(flat(3, 10), 8, flat(n, 10), eyeAt0(10, 9))[0]).toBe(1);
  });

  it("makes pixels leave earlier the farther they are from the eyes, at equal noise", () => {
    const t = dissolveTimes(flat(1, 30), 10, flat(0.5, 30), eyeAt0(30, 29));
    for (let i = 1; i < 30; i++) expect(t[i]).toBeLessThan(t[i - 1]);
  });

  it("ignores depth once the eyes are known: the body goes before the head even at its core", () => {
    const depth = new Float32Array([1, 1, 1, 1, 1, 1, 1, 1, 9, 9]);
    const t = dissolveTimes(depth, 9, flat(0.5, 10), eyeAt0(10, 9));
    expect(t[8]).toBeLessThan(t[7]);
    expect(t[9]).toBeLessThan(t[8]);
  });

  it("puts a pixel at or past the reach in the earliest band", () => {
    const t = dissolveTimes(flat(1, 12), 4, flat(0.5, 12), eyeAt0(12, 6));
    expect(t[6]).toBe(t[11]);
    expect(t[6]).toBeLessThan(0.25);
  });

  it("lets noise move a pixel by at most 0.25, and not at all on an eye", () => {
    const at = (n: number) => dissolveTimes(flat(1, 20), 4, flat(n, 20), eyeAt0(20, 10));
    const lo = at(0);
    const hi = at(0.999);
    expect(hi[0] - lo[0]).toBe(0);
    expect(hi[5] - lo[5]).toBeGreaterThan(0);
    for (let i = 0; i < 20; i++) expect(hi[i] - lo[i]).toBeLessThanOrEqual(0.25);
  });

  it("counts the nearest of several eyes", () => {
    const t = dissolveTimes(flat(1, 40), 4, flat(0.5, 40), { width: 40, points: [{ x: 0, y: 0 }, { x: 39, y: 0 }], reach: 20 });
    expect(t[39]).toBe(1);
    expect(t[38]).toBe(t[1]);
    expect(t[20]).toBeLessThan(t[10]);
  });

  it("measures the distance in 2-D from the mask width", () => {
    // 4x4 mask, eye at (0, 0): (0, 1) is 1 px away, (3, 0) is 3 px away.
    const t = dissolveTimes(flat(1, 16), 4, flat(0.5, 16), eyeAt0(4, 5));
    expect(t[4]).toBe(t[1]);
    expect(t[4]).toBeGreaterThan(t[3]);
  });

  it("stays in [0, 1]", () => {
    const t = dissolveTimes(new Float32Array([0, 50, Infinity]), 10, new Float32Array([0.99, 0.99, 0.99]), { width: 3, points: [{ x: 1, y: 0 }], reach: 1 });
    expect(t.length).toBe(3);
    for (const v of t) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe("frontPassS", () => {
  it("is when the front is halfway through a pixel: its alpha is neither 0 nor full", () => {
    for (const time of [0, 0.3, 0.7, 1]) {
      const a = dissolveAlpha(new Float32Array([1]), new Float32Array([time]), frontPassS(time))[3];
      expect(a).toBeGreaterThan(0);
      expect(a).toBeLessThan(255);
    }
  });

  it("comes later for a later pixel, and by 0.6 for the last one", () => {
    expect(frontPassS(0)).toBeGreaterThan(0);
    expect(frontPassS(0.5)).toBeGreaterThan(frontPassS(0.2));
    expect(frontPassS(1)).toBeLessThanOrEqual(0.6);
  });
});

describe("timeAt", () => {
  it("reads the time of the mask pixel under a normalized point", () => {
    // 4x2 mask: the point (0.6, 0.75) falls in column 2, row 1.
    const times = new Float32Array([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]);
    expect(timeAt(times, 4, 2, { x: 0.6, y: 0.75 })).toBeCloseTo(0.6);
    expect(timeAt(times, 4, 2, { x: 0.01, y: 0.01 })).toBe(0);
  });

  it("clamps a point on the far edge to the last pixel", () => {
    const times = new Float32Array([0, 0.1, 0.2, 0.3]);
    expect(timeAt(times, 2, 2, { x: 1, y: 1 })).toBeCloseTo(0.3);
  });
});

describe("createDissolveLock", () => {
  const reachOf = (v: number) => () => v;

  it("freezes the scale and the eye reach from the first frame that found the person", () => {
    const lock = createDissolveLock();
    expect(lock.update(30, true, reachOf(80))).toEqual({ scale: 30, reach: 80 });
    expect(lock.update(45, true, reachOf(120))).toEqual({ scale: 30, reach: 80 });
  });

  it("freezes nothing from a frame that missed the person, and follows that frame", () => {
    const lock = createDissolveLock();
    expect(lock.update(1, true, reachOf(5))).toEqual({ scale: 1, reach: 5 });
    expect(lock.update(1, false, reachOf(5))).toEqual({ scale: 1, reach: null });
    expect(lock.update(30, true, reachOf(80))).toEqual({ scale: 30, reach: 80 });
  });

  it("stays outline inward for the whole phase when the eyes were missing as it locked", () => {
    const lock = createDissolveLock();
    expect(lock.update(30, false, reachOf(80))).toEqual({ scale: 30, reach: null });
    expect(lock.update(30, true, reachOf(80))).toEqual({ scale: 30, reach: null });
  });

  it("keeps the eye order for the whole phase once locked with eyes, even if the face is lost", () => {
    const lock = createDissolveLock();
    lock.update(30, true, reachOf(80));
    expect(lock.update(30, false, reachOf(0))).toEqual({ scale: 30, reach: 80 });
  });

  it("computes the reach only while not locked", () => {
    const lock = createDissolveLock();
    let calls = 0;
    const counting = () => (calls++, 80);
    lock.update(30, true, counting);
    lock.update(30, true, counting);
    lock.update(30, true, counting);
    expect(calls).toBe(1);
  });

  it("starts over after reset", () => {
    const lock = createDissolveLock();
    lock.update(30, false, reachOf(80));
    lock.reset();
    expect(lock.update(50, true, reachOf(90))).toEqual({ scale: 50, reach: 90 });
  });
});

describe("eyeReach", () => {
  it("is the largest distance from the nearest eye over person pixels", () => {
    // Row of 6: person on 1..4, pixel 0 and 5 are background.
    const depth = new Float32Array([0, 1, 2, 2, 1, 0]);
    expect(eyeReach(depth, 6, [{ x: 2, y: 0 }])).toBe(2);
    expect(eyeReach(depth, 6, [{ x: 1, y: 0 }, { x: 4, y: 0 }])).toBe(1);
  });

  it("measures in 2-D", () => {
    const depth = new Float32Array([1, 1, 1, 1]);
    expect(eyeReach(depth, 2, [{ x: 0, y: 0 }])).toBeCloseTo(Math.SQRT2);
  });

  it("is at least 1, and 1 with no eyes or no person", () => {
    expect(eyeReach(new Float32Array([1]), 1, [{ x: 0.5, y: 0 }])).toBe(1);
    expect(eyeReach(new Float32Array([1, 1, 1]), 3, [])).toBe(1);
    expect(eyeReach(new Float32Array([0, 0, 0]), 3, [{ x: 0, y: 0 }])).toBe(1);
  });
});

describe("dissolveAlpha", () => {
  const mask = new Float32Array([1, 1, 0.6, 0]);
  const times = new Float32Array([0.1, 0.999, 0.5, 0.5]);

  it("is black and fully transparent at s = 0", () => {
    const a = dissolveAlpha(mask, times, 0);
    expect(Array.from(a)).toEqual(new Array(16).fill(0));
  });

  // Changed 2026-12-08: the soft edge of the mask left the person's outline showing after the dissolve.
  it("covers the person's soft edge fully once the front has passed (confidence 0.5 and up)", () => {
    for (const s of [0.6, 0.75]) {
      const a = dissolveAlpha(mask, times, s);
      expect([0, 1, 2, 3].map((i) => alphaAt(a, i))).toEqual([255, 255, 255, 0]);
      expect([a[0], a[1], a[2]]).toEqual([0, 0, 0]);
    }
  });

  it("ramps the plate in from confidence 0.1 to 0.5", () => {
    const edge = new Float32Array([0.1, 0.3, 0.5]);
    const a = dissolveAlpha(edge, new Float32Array(3), 0.7);
    expect([0, 1, 2].map((i) => alphaAt(a, i))).toEqual([0, 128, 255]);
  });

  it("fades the whole frame to the plate over the last quarter, so no outline is left when it ends", () => {
    const bg = new Float32Array([0]);
    const t = new Float32Array([0.5]);
    expect(alphaAt(dissolveAlpha(bg, t, 0.75), 0)).toBe(0);
    expect(alphaAt(dissolveAlpha(bg, t, 0.875), 0)).toBe(128);
    expect(alphaAt(dissolveAlpha(bg, t, 1), 0)).toBe(255);
    // A person pixel the front has not reached yet (cannot happen past 0.6, but the fade still applies).
    expect(alphaAt(dissolveAlpha(new Float32Array([1]), new Float32Array([5]), 0.875), 0)).toBe(128);
  });

  it("covers an edge pixel before the centre", () => {
    const a = dissolveAlpha(mask, times, 0.3);
    expect(alphaAt(a, 0)).toBe(255);
    expect(alphaAt(a, 1)).toBe(0);
  });

  it("never decreases as s grows", () => {
    let prev = dissolveAlpha(mask, times, 0);
    for (let s = 0.02; s <= 1; s += 0.02) {
      const next = dissolveAlpha(mask, times, s);
      for (let i = 0; i < 4; i++) expect(alphaAt(next, i)).toBeGreaterThanOrEqual(alphaAt(prev, i));
      prev = next;
    }
  });

  it("reuses the out buffer when it has the right size", () => {
    const out = new Uint8ClampedArray(16);
    expect(dissolveAlpha(mask, times, 0.5, out)).toBe(out);
  });
});

describe("dilateMask", () => {
  it("spreads each pixel to its 8 neighbours, taking the highest", () => {
    // 4x3, one 1 at (1,1) and a 0.5 at (3,2).
    const m = new Float32Array(12);
    m[5] = 1;
    m[11] = 0.5;
    const out = dilateMask(m, 4, 3);
    expect(Array.from(out)).toEqual([1, 1, 1, 0, 1, 1, 1, 0.5, 1, 1, 1, 0.5]);
  });

  it("keeps a lone pixel in a corner inside the frame", () => {
    const m = new Float32Array(9);
    m[0] = 0.8;
    expect(Array.from(dilateMask(m, 3, 3))).toEqual([0.8, 0.8, 0, 0.8, 0.8, 0, 0, 0, 0].map(Math.fround));
  });

  it("writes into the given buffer, never the input", () => {
    const m = new Float32Array([0, 1, 0]);
    const out = new Float32Array(3);
    expect(dilateMask(m, 3, 1, out)).toBe(out);
    expect(Array.from(m)).toEqual([0, 1, 0]);
    expect(Array.from(out)).toEqual([1, 1, 1]);
  });
});

describe("blurAlpha", () => {
  const rgba = (alphas: number[]) => new Uint8ClampedArray(alphas.flatMap((a) => [0, 0, 0, a]));
  const alphas = (px: Uint8ClampedArray) => Array.from(px).filter((_, i) => i % 4 === 3);

  it("spreads a lone pixel with 1-4-6-4-1 weights both ways, so mask steps upscale smooth", () => {
    const a = new Array(25).fill(0);
    a[12] = 255;
    const out = alphas(blurAlpha(rgba(a), 5, 5));
    expect(out[12]).toBe(36);
    expect(out[11]).toBe(24);
    expect(out[6]).toBe(16);
    expect(out[0]).toBe(1);
  });

  it("leaves a flat field unchanged, edges included", () => {
    expect(alphas(blurAlpha(rgba(new Array(12).fill(200)), 4, 3))).toEqual(new Array(12).fill(200));
  });

  it("turns a hard step into a ramp and keeps the colour channels black", () => {
    const step = [0, 0, 0, 255, 255, 255];
    const out = blurAlpha(rgba(step), 6, 1);
    expect(alphas(out)).toEqual([0, 16, 80, 175, 239, 255]);
    expect(Array.from(out).filter((_, i) => i % 4 !== 3).every((v) => v === 0)).toBe(true);
  });

  it("writes into the given buffer", () => {
    const out = new Uint8ClampedArray(4);
    expect(blurAlpha(rgba([9]), 1, 1, out)).toBe(out);
    expect(out[3]).toBe(9);
  });
});

describe("revealFront", () => {
  it("runs the front over 0.6 of the phase with a 0.1 soft band, and the whole frame from 0.75", () => {
    expect(revealFront(0)).toEqual({ front: 0, whole: 0 });
    const mid = revealFront(0.3);
    expect(mid.front).toBeCloseTo(0.55);
    expect(mid.whole).toBe(0);
    const late = revealFront(0.875);
    expect(late.front).toBeCloseTo((0.875 / 0.6) * 1.1);
    expect(late.whole).toBeCloseTo(0.5);
    expect(revealFront(1).whole).toBe(1);
  });

  it("is the front dissolveAlpha cuts with", () => {
    const rgba = dissolveAlpha(new Float32Array([1]), new Float32Array([0.5]), 0.3);
    expect(rgba[3]).toBe(128);
  });
});

describe("revealBytes", () => {
  it("packs the time in R and the cover from 0.1 to 0.5 confidence in G, opaque", () => {
    const out = revealBytes(new Float32Array([0, 0.5, 1]), new Float32Array([0.05, 0.3, 0.9]));
    expect(Array.from(out)).toEqual([0, 0, 0, 255, 128, 128, 0, 255, 255, 255, 0, 255]);
  });

  it("reuses an output buffer of the right size", () => {
    const buf = new Uint8Array(4);
    expect(revealBytes(new Float32Array([1]), new Float32Array([1]), buf)).toBe(buf);
  });
});

describe("emberAt", () => {
  it("glows in the middle of the soft band and nowhere on either side, scaled by the cover", () => {
    expect(emberAt(0, 1)).toBe(0);
    expect(emberAt(1, 1)).toBe(0);
    expect(emberAt(0.5, 1)).toBeCloseTo(0.55);
    expect(emberAt(0.25, 1)).toBeCloseTo(0.4125);
    expect(emberAt(0.5, 0.5)).toBeCloseTo(0.275);
    expect(emberAt(-0.2, 1)).toBe(0);
    expect(emberAt(1.3, 1)).toBe(0);
  });

  it("runs from deep red to hot white-orange", () => {
    expect(EMBER).toEqual([[0, [0.35, 0.02, 0]], [0.5, [1, 0.35, 0.05]], [1, [1, 0.85, 0.5]]]);
  });
});

describe("genjutsuGrade", () => {
  it("leaves the colour alone at no atmosphere", () => {
    expect(genjutsuGrade([0.5, 0.4, 0.3], 0, 1)).toEqual([0.5, 0.4, 0.3]);
  });

  it("pulls the colour 70% toward its luminance in red at full atmosphere", () => {
    const [r, g, b] = genjutsuGrade([0.5, 0.5, 0.5], 1, 0);
    expect(r).toBeCloseTo(0.15 + 0.7 * 0.625);
    expect(g).toBeCloseTo(0.15 + 0.7 * 0.09);
    expect(b).toBeCloseTo(0.15 + 0.7 * 0.06);
  });

  it("darkens toward the corners by up to 85%, from 0.35 of the half diagonal", () => {
    const centre = genjutsuGrade([0.5, 0.5, 0.5], 1, 0.35);
    const corner = genjutsuGrade([0.5, 0.5, 0.5], 1, 1);
    expect(centre[0]).toBeCloseTo(0.15 + 0.7 * 0.625);
    expect(corner[0]).toBeCloseTo((0.15 + 0.7 * 0.625) * 0.15);
  });
});
