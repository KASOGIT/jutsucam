import { describe, expect, it } from "vitest";
import { CHARM_PINK, cloudBands, HEART_MS, heartFrame, spawnHeart } from "../src/core/charm";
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

describe("hearts", () => {
  const rect = { cx: 200, cy: 300, w: 100, h: 400 };

  it("spawns around the clone's upper body, sized from its width", () => {
    expect(spawnHeart(rect, 5000, () => 0)).toEqual({ x: 120, y: 100, size: 15, born: 5000 });
    const h = spawnHeart(rect, 5000, () => 0.5);
    expect([h.x, h.y, h.born]).toEqual([200, 200, 5000]);
    expect(h.size).toBeCloseTo(22.5, 6);
  });

  it("pops to 1.2x in 150 ms, settles at 1x by 300 ms, rises and fades over its last 30 %", () => {
    const h = { x: 100, y: 200, size: 20, born: 1000 };
    expect(heartFrame(h, 999)).toBeNull();
    expect(heartFrame(h, 1000)).toEqual({ x: 100, y: 200, size: 0, alpha: 1 });
    expect(heartFrame(h, 1150)!.size).toBeCloseTo(24, 6);
    expect(heartFrame(h, 1300)!.size).toBeCloseTo(20, 6);
    expect(heartFrame(h, 1600)!.alpha).toBe(1);
    expect(heartFrame(h, 1000 + 0.85 * HEART_MS)!.alpha).toBeCloseTo(0.5, 6);
    expect(heartFrame(h, 1000 + HEART_MS / 2)!.y).toBeCloseTo(200 - 30, 6);
    expect(heartFrame(h, 1000 + HEART_MS)).toBeNull();
  });

  it("lives 1.2 s and is pink", () => {
    expect(HEART_MS).toBe(1200);
    expect(CHARM_PINK).toEqual({ r: 255, g: 120, b: 190 });
  });
});
