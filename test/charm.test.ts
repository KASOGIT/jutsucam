import { describe, expect, it } from "vitest";
import { CHARM_PINK, charmBox, charmGrade, cloudBands, cloudCover, HEART_MS, heartFrame, spawnHeart } from "../src/core/charm";
import { cloneRect } from "../src/core/clones";

describe("cloneRect", () => {
  // Person box in the middle third of a 900x600 frame; a clone 300 px left, scaled 0.8 about the box's feet.
  const box = { x0: 0.4, y0: 0.2, x1: 0.6, y1: 0.9 };
  const clone = { dx: -300, dy: 0, scale: 0.8, anchorX: 450, anchorY: 540 };

  it("places the clone's box where the clone is drawn", () => {
    const r = cloneRect(box, clone, 900, 600);
    expect(r.cx).toBeCloseTo(150, 6);
    expect(r.cy).toBeCloseTo(540 - 210 * 0.8, 6);
    expect(r.w).toBeCloseTo(144, 6);
    expect(r.h).toBeCloseTo(336, 6);
  });

  it("is the person's own box for a clone with no move or scale", () => {
    const r = cloneRect(box, { dx: 0, dy: 0, scale: 1, anchorX: 450, anchorY: 540 }, 900, 600);
    [r.cx, r.cy, r.w, r.h].forEach((v, i) => expect(v).toBeCloseTo([450, 330, 180, 420][i], 6));
  });
});

describe("cloudBands", () => {
  const rect = { cx: 200, cy: 300, w: 100, h: 400 };

  // Below the chin: seated, the box runs from the top of the head to the frame bottom, the chin near 51 %.
  it("lays three bands across the clone at 60, 76 and 92 % of its height, 1.3 of its width", () => {
    const bands = cloudBands(rect, 0);
    expect(bands).toHaveLength(3);
    [100 + 240, 100 + 304, 100 + 368].forEach((y, i) => expect(bands[i].y).toBeCloseTo(y, 6));
    for (const b of bands) {
      expect(b.width).toBeCloseTo(130, 6);
      expect(b.puffR).toBeCloseTo(22, 6);
    }
  });

  it("drifts sideways by at most 6 % of the clone's width", () => {
    const xs = [0, 700, 1500, 4000, 9000].flatMap((t) => cloudBands(rect, t).map((b) => b.x));
    for (const x of xs) expect(Math.abs(x - 200)).toBeLessThanOrEqual(6 + 1e-9);
    expect(cloudBands(rect, 0)[0].x).not.toBeCloseTo(cloudBands(rect, 1000)[0].x, 3);
  });

  it("has no bands for an empty clone", () => {
    expect(cloudBands({ cx: 0, cy: 0, w: 0, h: 0 }, 0)).toEqual([]);
  });
});

describe("charmGrade", () => {
  const luma = (c: number[]) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

  it("keeps black dark and white light, with a rose cast in between", () => {
    charmGrade([0, 0, 0]).forEach((v, i) => expect(v).toBeCloseTo([0.06, 0.012, 0.048][i], 6));
    charmGrade([1, 1, 1]).forEach((v, i) => expect(v).toBeCloseTo([1, 0.964, 0.97][i], 6));
    charmGrade([0.5, 0.5, 0.5]).forEach((v, i) => expect(v).toBeCloseTo([0.74, 0.488, 0.572][i], 6));
  });

  it("never turns a lighter grey into a darker one", () => {
    const l = Array.from({ length: 21 }, (_, i) => luma(charmGrade([i / 20, i / 20, i / 20])));
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeGreaterThan(l[i - 1]);
  });

  it("keeps part of the pixel's own colour: skin and a blue shirt of one luma stay apart", () => {
    expect(charmGrade([0.2, 0.4, 0.9])[2]).toBeGreaterThan(charmGrade([0.6, 0.35, 0.3])[2] + 0.1);
  });
});

describe("cloudCover", () => {
  it("leaves the face clear: nothing down to 56 % of the clone's height, at any side", () => {
    for (const u of [-1, -0.3, 0, 0.3, 1]) for (const v of [-0.5, 0, 0.51, 0.56]) expect(cloudCover(u, v)).toBe(0);
  });

  it("is full from 85 % of the height down, past the clone's own width", () => {
    for (const u of [-0.55, 0, 0.55]) for (const v of [0.85, 1, 1.4]) expect(cloudCover(u, v)).toBe(1);
    expect(cloudCover(0, 0.705)).toBeCloseTo(0.5, 6);
  });

  it("fades out sideways by 1.1 clone widths, the same on both sides", () => {
    expect(cloudCover(0.825, 1)).toBeCloseTo(0.5, 6);
    expect(cloudCover(-0.825, 1)).toBeCloseTo(0.5, 6);
    expect(cloudCover(1.1, 1)).toBe(0);
    expect(cloudCover(-3, 1)).toBe(0);
  });
});

describe("charmBox", () => {
  const box = { x0: 0.3, y0: 0.2, x1: 0.7, y1: 1 };

  it("ignores a hand raised above the head's height at the cast, so the clouds stay below the chin", () => {
    expect(charmBox({ ...box, y0: 0 }, 0.2)).toEqual(box);
  });

  it("follows a head going lower, and is the box itself before the cast's height is known", () => {
    expect(charmBox({ ...box, y0: 0.35 }, 0.2)).toEqual({ ...box, y0: 0.35 });
    expect(charmBox(box, null)).toEqual(box);
  });
});

describe("hearts", () => {
  const rect = { cx: 200, cy: 300, w: 100, h: 400 };
  const still = { x: 100, y: 200, size: 20, born: 1000, phase: 0, back: false };

  it("spawns around the clone's upper body, sized from its width", () => {
    const low = spawnHeart(rect, 5000, () => 0);
    expect([low.x, low.y, low.born]).toEqual([120, 100, 5000]);
    const h = spawnHeart(rect, 5000, () => 0.5);
    expect([h.x, h.y, h.born, h.back]).toEqual([200, 200, 5000, false]);
    expect(h.size).toBeCloseTo(16.5, 6);
  });

  it("puts some hearts behind the person, at three quarters of the size", () => {
    const h = spawnHeart(rect, 0, () => 0);
    expect(h.back).toBe(true);
    expect(h.size).toBeCloseTo(8.25, 6);
  });

  it("puts 40 % of them there", () => {
    const at = (last: number) => {
      const draws = [0.5, 0.5, 0.5, 0.5, last];
      return spawnHeart(rect, 0, () => draws.shift()!).back;
    };
    expect(at(0.39)).toBe(true);
    expect(at(0.41)).toBe(false);
  });

  it("pops to 1.2x in 150 ms, settles at 1x by 300 ms and rises three sizes over its life", () => {
    expect(heartFrame(still, 999)).toBeNull();
    expect(heartFrame(still, 1000)).toMatchObject({ x: 100, y: 200, size: 0, alpha: 1, burst: 0 });
    expect(heartFrame(still, 1150)!.size).toBeCloseTo(24, 6);
    expect(heartFrame(still, 1300)!.size).toBeCloseTo(20, 6);
    expect(heartFrame(still, 1000 + 900)!.y).toBeCloseTo(200 - 30, 6);
    expect(heartFrame(still, 1000 + 1800)).toBeNull();
  });

  it("bursts over its last 300 ms: whole until then, swelling and gone at the end", () => {
    expect(heartFrame(still, 1000 + 1500)).toMatchObject({ alpha: 1, burst: 0, size: 20 });
    const mid = heartFrame(still, 1000 + 1650)!;
    expect(mid.burst).toBeCloseTo(0.5, 6);
    expect(mid.alpha).toBeCloseTo(0.5, 6);
    expect(mid.size).toBeCloseTo(23, 6);
  });

  it("sways by at most 0.3 of its size and turns by at most 0.6 rad, so it never shows edge on", () => {
    const frames = Array.from({ length: 18 }, (_, i) => heartFrame({ ...still, phase: 1.3 }, 1000 + i * 100)!);
    for (const f of frames) {
      expect(Math.abs(f.x - 100)).toBeLessThanOrEqual(6 + 1e-9);
      expect(Math.abs(f.turn)).toBeLessThanOrEqual(0.6 + 1e-9);
      expect(Math.abs(f.tilt)).toBeLessThanOrEqual(0.15 + 1e-9);
    }
    expect(Math.max(...frames.map((f) => f.x)) - Math.min(...frames.map((f) => f.x))).toBeGreaterThan(6);
    expect(Math.max(...frames.map((f) => f.turn)) - Math.min(...frames.map((f) => f.turn))).toBeGreaterThan(0.6);
  });

  it("lives 1.8 s and is pink", () => {
    expect(HEART_MS).toBe(1800);
    expect(CHARM_PINK).toEqual({ r: 255, g: 120, b: 190 });
  });
});
