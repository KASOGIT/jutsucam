import { describe, expect, it } from "vitest";
import { canStart } from "../src/core/clones";
import { autoEndMs } from "../src/core/fireball";
import { createReaperController, reaperAnchors, soulPoint } from "../src/core/reaper";

// Timeline from the plan: charge 1000 (mood in); VANISH spectre 0-800, eyes 500-800, arm 800-1400 and out
// 2200-2500, soul and drain 1400-2200, swallow 2200-2500, outline 2000-2500; VANISHED holds drained for 3000;
// REAPPEAR eyes out 0-400, soul back 0-1200, swallow 0-200, spectre out 600-1600, drain 800-2000,
// outline 800-1400, mood 1200-2000.
describe("createReaperController", () => {
  const at = (path: [string, number][]) => {
    const c = createReaperController();
    let step = c.update("IDLE", 0);
    for (const [state, t] of path) step = c.update(state as never, t);
    return step;
  };
  const charging = (e: number) => at([["CHARGING", 0], ["CHARGING", e]]);
  const vanish = (e: number) => at([["VANISH", 0], ["VANISH", e]]);
  const reappear = (e: number) => at([["REAPPEAR", 0], ["REAPPEAR", e]]);
  const off = { mood: 0, spectre: 0, eyes: 0, arm: 0, soul: 0, swallow: 0, drain: 0, outline: 0 };
  const sealed = { mood: 1, spectre: 1, eyes: 1, arm: 0, soul: 1, swallow: 1, drain: 1, outline: 1 };

  it("is off when idle", () => {
    expect(at([])).toEqual(off);
  });

  it("only darkens the mood through the charge", () => {
    expect(charging(0)).toEqual(off);
    expect(charging(500)).toEqual({ ...off, mood: 0.5 });
    expect(charging(1000)).toEqual({ ...off, mood: 1 });
  });

  it("raises the spectre over 800 ms and opens its eyes from 500", () => {
    expect(vanish(0)).toEqual({ ...off, mood: 1 });
    expect(vanish(400).spectre).toBeCloseTo(0.5, 6);
    expect(vanish(499).eyes).toBe(0);
    expect(vanish(650).eyes).toBeCloseTo(0.5, 6);
    expect(vanish(800)).toEqual({ ...off, mood: 1, spectre: 1, eyes: 1 });
  });

  it("reaches the arm into the chest from 800 to 1400, the soul and drain not yet started", () => {
    expect(vanish(1100).arm).toBeCloseTo(0.5, 6);
    expect(vanish(1400)).toEqual({ ...off, mood: 1, spectre: 1, eyes: 1, arm: 1 });
  });

  it("pulls the soul to the hood and drains the person from 1400 to 2200, the outline from 2000", () => {
    const mid = vanish(1800);
    expect(mid.soul).toBeCloseTo(0.5, 6);
    expect(mid.drain).toBeCloseTo(0.5, 6);
    expect(mid.arm).toBe(1);
    expect(vanish(1999).outline).toBe(0);
    expect(vanish(2200).soul).toBe(1);
    expect(vanish(2200).swallow).toBe(0);
    expect(vanish(2250).outline).toBeCloseTo(0.5, 6);
  });

  it("swallows the soul and draws the arm back over the last 300 ms", () => {
    expect(vanish(2350).swallow).toBeCloseTo(0.5, 6);
    expect(vanish(2350).arm).toBeCloseTo(0.5, 6);
    expect(vanish(2500)).toEqual(sealed);
  });

  it("holds the drained look while vanished, and ends it by itself after 3000 ms", () => {
    expect(at([["VANISHED", 0], ["VANISHED", 2000]])).toEqual(sealed);
    expect(autoEndMs("reaperSeal")).toBe(3000);
  });

  it("closes the eyes, lets the soul flow back and the spectre fade, then gives the colour back", () => {
    expect(reappear(0)).toEqual(sealed);
    expect(reappear(100).swallow).toBeCloseTo(0.5, 6);
    expect(reappear(200).eyes).toBeCloseTo(0.5, 6);
    expect(reappear(600).soul).toBeCloseTo(0.5, 6);
    expect(reappear(600).spectre).toBe(1);
    expect(reappear(1100).spectre).toBeCloseTo(0.5, 6);
    expect(reappear(1100).outline).toBeCloseTo(0.5, 6);
    expect(reappear(1400).drain).toBeCloseTo(0.5, 6);
    expect(reappear(1199).mood).toBe(1);
    expect(reappear(1600).mood).toBeCloseTo(0.5, 6);
    expect(reappear(2000)).toEqual(off);
  });
});

describe("canStart reaperSeal", () => {
  it("needs only the segmenter", () => {
    expect(canStart("reaperSeal", { plate: false, segmenter: true, hands: false, face: false })).toBe(true);
    expect(canStart("reaperSeal", { plate: true, segmenter: false, hands: true, face: true })).toBe(false);
  });
});

describe("reaperAnchors", () => {
  // A 1280 x 720 frame; person box 200 wide, 400 tall, from (100, 100): left of centre, room on the right.
  const W = 1280;
  const H = 720;
  const box = { x0: 100, y0: 100, x1: 300, y1: 500 };
  const face = { chinX: 210, chinY: 220, height: 100 };
  // Spectre 1.2 x 400 = 480 tall, hood half width 0.17 x 480 = 81.6.
  const expectAnchors = (got: ReturnType<typeof reaperAnchors>, want: { chest: [number, number]; hood: [number, number]; height: number; side: number }) => {
    expect(got).not.toBeNull();
    expect(got!.chest.x).toBeCloseTo(want.chest[0], 6);
    expect(got!.chest.y).toBeCloseTo(want.chest[1], 6);
    expect(got!.hood.x).toBeCloseTo(want.hood[0], 6);
    expect(got!.hood.y).toBeCloseTo(want.hood[1], 6);
    expect(got!.height).toBeCloseTo(want.height, 6);
    expect(got!.side).toBe(want.side);
  };

  it("puts the chest 1.2 face heights below the chin, the hood beside the head on the roomier side at eye height", () => {
    // Hood x = 210 + (0.45 x 200 + 81.6); hood y = 220 - 0.6 x 100.
    expectAnchors(reaperAnchors(face, box, W, H), { chest: [210, 340], hood: [381.6, 160], height: 480, side: 1 });
  });

  it("falls back to 35 % down the person box, and 12 % down it for the hood, without a face", () => {
    expectAnchors(reaperAnchors(null, box, W, H), { chest: [200, 240], hood: [371.6, 148], height: 480, side: 1 });
  });

  it("stands on the left for a person right of centre, beside the head of a typical webcam shot, inside the frame", () => {
    // Head near the top, torso cut by the frame bottom: box 500 x 662, spectre 794.4 tall, hw 135.048.
    const webcam = reaperAnchors({ chinX: 650, chinY: 400, height: 260 }, { x0: 400, y0: 58, x1: 900, y1: 720 }, W, H)!;
    expectAnchors(webcam, { chest: [650, 712], hood: [650 - (225 + 135.048), 244], height: 794.4, side: -1 });
    expect(webcam.hood.x).toBeLessThan(400);
  });

  it("keeps the hood inside the frame when the person fills it", () => {
    // Box 1280 x 720: spectre 864 tall, hw 146.88; hood clamped to 1.4 hw from the left edge, 1.3 hw from the top.
    const full = reaperAnchors(null, { x0: 0, y0: 0, x1: W, y1: H }, W, H)!;
    expectAnchors(full, { chest: [640, 252], hood: [1.4 * 146.88, 1.3 * 146.88], height: 864, side: -1 });
    // Box 1100 wide, centre 550: hood x 550 + 495 + 146.88 would pass 1280 - 1.4 hw.
    const right = reaperAnchors(null, { x0: 0, y0: 0, x1: 1100, y1: H }, W, H)!;
    expect(right.side).toBe(1);
    expect(right.hood.x).toBeCloseTo(W - 1.4 * 146.88, 6);
  });

  it("has no anchors without a person", () => {
    expect(reaperAnchors(face, null, W, H)).toBeNull();
    expect(reaperAnchors(null, null, W, H)).toBeNull();
  });
});

describe("soulPoint", () => {
  const chest = { x: 200, y: 400 };
  const hood = { x: 260, y: 0 };

  it("starts at the chest and ends at the hood", () => {
    expect(soulPoint(chest, hood, 0)).toEqual(chest);
    expect(soulPoint(chest, hood, 1)).toEqual(hood);
  });

  it("travels on a curve, not the straight line, always getting closer to the hood", () => {
    const mid = soulPoint(chest, hood, 0.5);
    expect(Math.abs(mid.x - 230)).toBeGreaterThan(5);
    let last = Infinity;
    for (let i = 0; i <= 20; i++) {
      const p = soulPoint(chest, hood, i / 20);
      const d = Math.hypot(p.x - hood.x, p.y - hood.y);
      expect(d).toBeLessThan(last);
      last = d;
    }
  });

  it("clamps outside 0 to 1", () => {
    expect(soulPoint(chest, hood, -1)).toEqual(chest);
    expect(soulPoint(chest, hood, 2)).toEqual(hood);
  });
});
