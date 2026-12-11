import { describe, expect, it } from "vitest";
import { canStart } from "../src/core/clones";
import { autoEndMs } from "../src/core/fireball";
import { createReaperController, reaperAnchors, soulPoint } from "../src/core/reaper";

// Timeline from the plan (round 2): charge 1000 (mood in, flames to half); VANISH ghost in 0-600, beads
// 200-600, arm 500-1000 and out 1700-2000, soul pulled 1000-1900 and taken 1900-2200, grey 1000-1600, body
// gone 1700-2200, mood, ghost, flames and beads out 2200-2500; VANISHED is the empty room; REAPPEAR ghost back
// 0-400 and opens 400-800, soul falls 600-1200, burst and body in from 1200, colour back 1400-1900, out by 2000.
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
  const gone = { mood: 0, ghost: 0, flames: 0, beads: 0, arm: 0, soul: 0, glow: 0, drain: 0, body: 0, open: 0, burst: 0 };
  const off = { ...gone, body: 1 };

  it("shows the person and nothing else when idle", () => {
    expect(at([])).toEqual(off);
  });

  it("darkens the mood and brings the flames to half through the charge", () => {
    expect(charging(0)).toEqual(off);
    expect(charging(500)).toEqual({ ...off, mood: 0.5, flames: 0.25 });
    expect(charging(1000)).toEqual({ ...off, mood: 1, flames: 0.5 });
  });

  it("brings the ghost in over 600 ms, the flames to full by 300, the beads from 200", () => {
    expect(vanish(0)).toEqual({ ...off, mood: 1, flames: 0.5 });
    const v = vanish(300);
    expect(v.ghost).toBeCloseTo(0.5, 6);
    expect(v.flames).toBe(1);
    expect(v.beads).toBeCloseTo(0.25, 6);
    expect(vanish(600)).toMatchObject({ ghost: 1, beads: 1 });
  });

  it("reaches the arm into the chest from 500 to 1000, before the soul moves", () => {
    expect(vanish(499).arm).toBe(0);
    expect(vanish(750).arm).toBeCloseTo(0.5, 6);
    expect(vanish(1000)).toEqual({ ...off, mood: 1, ghost: 1, flames: 1, beads: 1, arm: 1 });
  });

  it("pulls the soul up from 1000 to 1900 as the person turns grey by 1600", () => {
    expect(vanish(1100).glow).toBeCloseTo(0.5, 6);
    const mid = vanish(1450);
    expect(mid.soul).toBeCloseTo(0.5, 6);
    expect(mid.drain).toBeCloseTo(0.75, 6);
    expect(mid.glow).toBe(1);
    expect(mid.body).toBe(1);
    expect(vanish(1600).drain).toBe(1);
  });

  it("fades the person out from 1700, draws the arm back, and the ghost takes the soul from 1900", () => {
    expect(vanish(1700)).toMatchObject({ body: 1, arm: 1 });
    expect(vanish(1850).arm).toBeCloseTo(0.5, 6);
    expect(vanish(1850).body).toBeCloseTo(0.7, 6);
    expect(vanish(1900)).toMatchObject({ soul: 1, glow: 1 });
    expect(vanish(2050).glow).toBeCloseTo(0.5, 6);
    expect(vanish(2200)).toMatchObject({ body: 0, glow: 0, arm: 0, ghost: 1, mood: 1 });
  });

  it("lets the ghost, flames, beads and mood go over the last 300 ms, leaving the empty room", () => {
    expect(vanish(2350)).toMatchObject({ mood: 0.5, ghost: 0.5, flames: 0.5, beads: 0.5 });
    expect(vanish(2500)).toEqual({ ...gone, soul: 1, drain: 1 });
    expect(at([["VANISHED", 0], ["VANISHED", 60000]])).toEqual(gone);
  });

  it("stays gone until the gesture is made again", () => {
    expect(autoEndMs("reaperSeal")).toBeNull();
  });

  it("brings the ghost back over 400 ms and opens it from 400", () => {
    expect(reappear(0)).toEqual({ ...gone, soul: 1, drain: 1 });
    const r = reappear(200);
    expect(r.ghost).toBeCloseTo(0.5, 6);
    expect(r.beads).toBeCloseTo(0.5, 6);
    expect(r.mood).toBeCloseTo(2 / 3, 6);
    expect(r.glow).toBe(0);
    expect(reappear(500).glow).toBeCloseTo(0.5, 6);
    expect(reappear(500).open).toBeCloseTo(0.25, 6);
  });

  it("lets the soul fall back to the chest from 600 to 1200", () => {
    expect(reappear(600)).toMatchObject({ soul: 1, glow: 1, open: 0.5 });
    expect(reappear(900).soul).toBeCloseTo(0.5, 6);
    expect(reappear(1200)).toMatchObject({ soul: 0, glow: 1, body: 0, burst: 0 });
  });

  it("fades the person in from the soul in a burst of flames, grey first, colour back by 1900", () => {
    const r = reappear(1300);
    expect(r.glow).toBeCloseTo(0.5, 6);
    expect(r.burst).toBeCloseTo(0.2, 6);
    expect(r.body).toBeCloseTo(0.25, 6);
    expect(reappear(1450).body).toBeCloseTo(0.625, 6);
    expect(reappear(1450).drain).toBeCloseTo(0.9, 6);
    expect(reappear(1600)).toMatchObject({ body: 1, mood: 1, flames: 1 });
    expect(reappear(1600).ghost).toBeCloseTo(0.8, 6);
  });

  it("lets everything go by 2000", () => {
    const r = reappear(1800);
    expect(r.mood).toBeCloseTo(0.5, 6);
    expect(r.ghost).toBeCloseTo(0.4, 6);
    expect(r.drain).toBeCloseTo(0.2, 6);
    expect(reappear(2000)).toEqual({ ...off, open: 1, burst: 1 });
  });
});

describe("canStart reaperSeal", () => {
  it("needs the segmenter and the room photo", () => {
    expect(canStart("reaperSeal", { plate: true, segmenter: true, hands: false, face: false })).toBe(true);
    expect(canStart("reaperSeal", { plate: false, segmenter: true, hands: true, face: true })).toBe(false);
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
