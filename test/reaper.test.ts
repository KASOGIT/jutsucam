import { describe, expect, it } from "vitest";
import { canStart } from "../src/core/clones";
import { autoEndMs } from "../src/core/fireball";
import { beadChain, cornerArm, veilTopEdge, armJoints, armShoulders, soulScale, createReaperController, hairStrand, handGrip, HOOD_WIDTH, noise1, ONI_FACE, ONI_HORN, veilCorners, REAPER, reaperAnchors, reaperLights, soulPoint, wispStrands } from "../src/core/reaper";

// Timeline from the plan (round 3): charge 1000 (mood in, flames to half); VANISH demon in with its veil
// open 0-600, beads 200-600, the hands reach 500-1000 and let go 1700-2000, soul pulled 1000-1900 and taken
// 1900-2200, grey 1000-1600, everything out 2200-2500; VANISHED is the empty room. Meet test 2026-12-12: the
// body turns see-through during the drain, gone 1200-2200; the veil closes around the arriving soul
// 1700-2100 and holds it, lit through the cloth, from 1900 until the demon goes.
// REAPPEAR demon back with its veil closed 0-400, the held soul light out as it opens 400-800, veil open
// 400-800, soul descends 600-1200, the person forms
// 1200-1600 as the soul fades by 1600, colour back 1400-1900, veil closes 1400-1900, all out by 2000.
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
  const gone = { mood: 0, ghost: 0, veil: 0, flames: 0, beads: 0, hands: 0, soul: 0, glow: 0, held: 0, drain: 0, body: 0 };
  const off = { ...gone, body: 1 };

  it("shows the person and nothing else when idle", () => {
    expect(at([])).toEqual(off);
  });

  it("darkens the mood and brings the flames to half through the charge", () => {
    expect(charging(0)).toEqual(off);
    expect(charging(500)).toEqual({ ...off, mood: 0.5, flames: 0.25 });
    expect(charging(1000)).toEqual({ ...off, mood: 1, flames: 0.5 });
  });

  it("brings the demon in with its veil open over 600 ms, the flames to full by 300, the beads from 200", () => {
    expect(vanish(0)).toEqual({ ...off, mood: 1, flames: 0.5 });
    const v = vanish(300);
    expect(v.ghost).toBeCloseTo(0.5, 6);
    expect(v.veil).toBeCloseTo(0.5, 6);
    expect(v.flames).toBe(1);
    expect(v.beads).toBeCloseTo(0.25, 6);
    expect(vanish(600)).toMatchObject({ ghost: 1, veil: 1, beads: 1 });
  });

  it("reaches the hands into the chest from 500 to 1000, before the soul moves", () => {
    expect(vanish(499).hands).toBe(0);
    expect(vanish(750).hands).toBeCloseTo(0.5, 6);
    expect(vanish(1000)).toEqual({ ...off, mood: 1, ghost: 1, veil: 1, flames: 1, beads: 1, hands: 1 });
  });

  it("pulls the soul up from 1000 to 1900 as the person turns grey by 1600", () => {
    expect(vanish(1100).glow).toBeCloseTo(0.5, 6);
    const mid = vanish(1450);
    expect(mid.soul).toBeCloseTo(0.5, 6);
    expect(mid.drain).toBeCloseTo(0.75, 6);
    expect(mid).toMatchObject({ glow: 1, hands: 1 });
    expect(mid.body).toBeCloseTo(0.75, 6);
    expect(vanish(1600).drain).toBe(1);
  });

  it("fades the person out from 1200 to 2200, lets the hands go from 1700, and the demon takes the soul from 1900", () => {
    expect(vanish(1200)).toMatchObject({ body: 1, hands: 1 });
    expect(vanish(1700).body).toBeCloseTo(0.5, 6);
    expect(vanish(1850).hands).toBeCloseTo(0.5, 6);
    expect(vanish(1850).body).toBeCloseTo(0.35, 6);
    expect(vanish(1900)).toMatchObject({ soul: 1, glow: 1 });
    expect(vanish(2050).glow).toBeCloseTo(0.5, 6);
    expect(vanish(2200)).toMatchObject({ body: 0, glow: 0, hands: 0, ghost: 1, mood: 1 });
  });

  it("closes the veil around the arriving soul, from 1700 to 2100", () => {
    expect(vanish(1700).veil).toBe(1);
    expect(vanish(1900).veil).toBeCloseTo(0.5, 6);
    expect(vanish(2100).veil).toBe(0);
  });

  it("holds the soul in the closed veil from 1900, lit through it, until the demon goes", () => {
    expect(vanish(1900).held).toBe(0);
    expect(vanish(2050).held).toBeCloseTo(0.5, 6);
    expect(vanish(2200).held).toBe(1);
    expect(vanish(2350).held).toBeCloseTo(0.5, 6);
  });

  it("lets the demon, flames, beads and mood go over the last 300 ms, leaving the empty room", () => {
    expect(vanish(2350)).toMatchObject({ mood: 0.5, ghost: 0.5, veil: 0, flames: 0.5, beads: 0.5 });
    expect(vanish(2500)).toEqual({ ...gone, soul: 1, drain: 1 });
    expect(at([["VANISHED", 0], ["VANISHED", 60000]])).toEqual(gone);
  });

  it("stays gone until the gesture is made again", () => {
    expect(autoEndMs("reaperSeal")).toBeNull();
  });

  it("brings the demon back with its veil closed, then opens the veil from 400 to 800", () => {
    expect(reappear(0)).toEqual({ ...gone, soul: 1, drain: 1 });
    const r = reappear(200);
    expect(r.ghost).toBeCloseTo(0.5, 6);
    expect(r.beads).toBeCloseTo(0.5, 6);
    expect(r.mood).toBeCloseTo(2 / 3, 6);
    expect(r).toMatchObject({ veil: 0, glow: 0 });
    expect(reappear(500).glow).toBeCloseTo(0.5, 6);
    expect(reappear(600).veil).toBeCloseTo(0.5, 6);
    expect(reappear(800).veil).toBe(1);
  });

  it("comes back holding the soul in its closed veil, the light going out as the veil opens", () => {
    expect(reappear(200).held).toBeCloseTo(0.5, 6);
    expect(reappear(400).held).toBe(1);
    expect(reappear(600).held).toBeCloseTo(0.5, 6);
    expect(reappear(800).held).toBe(0);
  });

  it("lets the soul descend to the chest from 600 to 1200", () => {
    expect(reappear(600)).toMatchObject({ soul: 1, glow: 1 });
    expect(reappear(900).soul).toBeCloseTo(0.5, 6);
    expect(reappear(1200)).toMatchObject({ soul: 0, glow: 1, body: 0, veil: 1 });
  });

  it("forms the person from the soul from 1200, grey first, while the veil closes and the colour returns by 1900", () => {
    const r = reappear(1400);
    expect(r.glow).toBeCloseTo(0.5, 6);
    expect(r.body).toBeCloseTo(0.5, 6);
    expect(r.drain).toBe(1);
    expect(r.veil).toBe(1);
    expect(reappear(1650).veil).toBeCloseTo(0.5, 6);
    expect(reappear(1650).drain).toBeCloseTo(0.5, 6);
    expect(reappear(1600)).toMatchObject({ body: 1, glow: 0, mood: 1, flames: 1 });
    expect(reappear(1600).ghost).toBeCloseTo(0.8, 6);
  });

  it("lets everything go by 2000", () => {
    const r = reappear(1800);
    expect(r.mood).toBeCloseTo(0.5, 6);
    expect(r.ghost).toBeCloseTo(0.4, 6);
    expect(r.drain).toBeCloseTo(0.2, 6);
    expect(reappear(2000)).toEqual(off);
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
  // Demon 1.4 x 400 = 560 tall, head half width 0.17 x 560 = 95.2.
  const expectAnchors = (got: ReturnType<typeof reaperAnchors>, want: { chest: [number, number]; hood: [number, number]; veil?: [number, number]; height: number; side: number }) => {
    expect(got).not.toBeNull();
    expect(got!.chest.x).toBeCloseTo(want.chest[0], 6);
    expect(got!.chest.y).toBeCloseTo(want.chest[1], 6);
    expect(got!.hood.x).toBeCloseTo(want.hood[0], 6);
    expect(got!.hood.y).toBeCloseTo(want.hood[1], 6);
    expect(got!.height).toBeCloseTo(want.height, 6);
    expect(got!.side).toBe(want.side);
    if (want.veil) {
      expect(got!.veil.x).toBeCloseTo(want.veil[0], 6);
      expect(got!.veil.y).toBeCloseTo(want.veil[1], 6);
    }
  };

  // Decided in Meet, 2026-12-12: the spectre is capped at 0.6 of the frame height, its head raised 1.6 face
  // heights above the chin, and the soul goes into its belly inside the veil, 2.2 hw below the head.
  // Here 1.4 x 400 = 560 passes 0.6 x 720 = 432: hw = 0.17 x 432 = 73.44.
  it("puts the chest 1.2 face heights below the chin, the head beside yours on the roomier side, raised, the belly 2.2 hw below it", () => {
    // Head x = 210 + (0.45 x 200 + 73.44); head y = 220 - 1.6 x 100 = 60, held at one hw from the top.
    expectAnchors(reaperAnchors(face, box, W, H), { chest: [210, 340], hood: [373.44, 73.44], veil: [373.44, 73.44 + 2.2 * 73.44], height: 432, side: 1 });
  });

  it("keeps a smaller person's own scale under the cap", () => {
    // Box 200 x 300: 1.4 x 300 = 420, under 432; hw 71.4.
    const small = reaperAnchors({ chinX: 210, chinY: 300, height: 80 }, { x0: 100, y0: 100, x1: 300, y1: 400 }, W, H)!;
    expectAnchors(small, { chest: [210, 396], hood: [210 + 90 + 71.4, 300 - 128], veil: [371.4, 172 + 2.2 * 71.4], height: 420, side: 1 });
  });

  it("holds the belly one hw above the frame bottom", () => {
    // Head y = 700 - 160 = 540; the belly 540 + 161.568 passes 720 - 73.44.
    const low = reaperAnchors({ chinX: 210, chinY: 700, height: 100 }, box, W, H)!;
    expect(low.hood.y).toBeCloseTo(540, 6);
    expect(low.veil.y).toBeCloseTo(720 - 73.44, 6);
  });

  it("falls back to 35 % down the person box for the chest, and the box top for the head, without a face", () => {
    expectAnchors(reaperAnchors(null, box, W, H), { chest: [200, 240], hood: [363.44, 100], height: 432, side: 1 });
  });

  it("stands on the left for a person right of centre, beside the head of a typical webcam shot, inside the frame", () => {
    // Box 500 x 662: 926.8 capped to 432, hw 73.44; the head y 400 - 416 is held at one hw from the top.
    const webcam = reaperAnchors({ chinX: 650, chinY: 400, height: 260 }, { x0: 400, y0: 58, x1: 900, y1: 720 }, W, H)!;
    expectAnchors(webcam, { chest: [650, 712], hood: [650 - (225 + 73.44), 73.44], veil: [650 - (225 + 73.44), 73.44 + 2.2 * 73.44], height: 432, side: -1 });
    expect(webcam.hood.x).toBeLessThan(400);
  });

  it("keeps the head inside the frame when the person fills it", () => {
    // Box 1280 x 720: hw 73.44; head clamped to 1.4 hw from the left edge, 1 hw from the top.
    const full = reaperAnchors(null, { x0: 0, y0: 0, x1: W, y1: H }, W, H)!;
    expectAnchors(full, { chest: [640, 252], hood: [1.4 * 73.44, 73.44], veil: [1.4 * 73.44, 73.44 + 2.2 * 73.44], height: 432, side: -1 });
    // Box 1200 wide, centre 600: head x 600 + 540 + 73.44 would pass 1280 - 1.4 hw.
    const right = reaperAnchors(null, { x0: 0, y0: 0, x1: 1200, y1: H }, W, H)!;
    expect(right.side).toBe(1);
    expect(right.hood.x).toBeCloseTo(W - 1.4 * 73.44, 6);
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

describe("REAPER colours", () => {
  const near = (got: readonly number[], want: number[]) => want.forEach((v, i) => expect(got[i]).toBeCloseTo(v / 255, 6));
  it("holds the night, lift, soul, stream, flame colours and the vignette", () => {
    near(REAPER.night, [150, 215, 215]);
    near(REAPER.lift, [5, 15, 35]);
    near(REAPER.soul, [40, 120, 255]);
    near(REAPER.stream, [200, 235, 255]);
    near(REAPER.flame, [230, 160, 210]);
    expect(REAPER.vignette).toBe(0.45);
  });

  it("keeps the oni colours of the 2D drawing for the shader", () => {
    near(REAPER.skin, [59, 64, 77]);
    near(REAPER.dark, [34, 37, 46]);
    near(REAPER.horn, [74, 30, 30]);
    near(REAPER.hair, [236, 240, 226]);
    near(REAPER.veil, [240, 242, 246]);
    near(REAPER.fold, [140, 148, 162]);
    near(REAPER.eye, [191, 244, 255]);
  });
});

describe("reaperLights", () => {
  const anchors = { chest: { x: 500, y: 400 }, hood: { x: 800, y: 150 }, veil: { x: 800, y: 300 }, height: 1000, side: 1, top: 200 };
  const step = (glow: number, flames: number) => ({ mood: 1, ghost: 1, veil: 1, flames, beads: 1, hands: 1, soul: 0.5, glow, held: 0, drain: 0, body: 1 });

  it("puts the soul light on the soul, 3 hood widths wide, at 0.6 of the glow", () => {
    const l = reaperLights(step(0.5, 1), anchors, { x: 600, y: 250 }, 1280);
    expect(l.soul.x).toBe(600);
    expect(l.soul.y).toBe(250);
    expect(l.soul.r).toBeCloseTo(3 * HOOD_WIDTH * 1000, 6);
    expect(l.soul.strength).toBeCloseTo(0.3, 6);
  });

  it("lights both frame sides from the flames, 0.35 of their level, a quarter of the width deep", () => {
    const l = reaperLights(step(1, 0.5), anchors, { x: 0, y: 0 }, 1280);
    expect(l.flames.strength).toBeCloseTo(0.175, 6);
    expect(l.flames.reach).toBeCloseTo(320, 6);
  });

  it("is dark without glow or flames", () => {
    const l = reaperLights(step(0, 0), anchors, { x: 0, y: 0 }, 1280);
    expect(l.soul.strength).toBe(0);
    expect(l.flames.strength).toBe(0);
  });
});

describe("noise1", () => {
  it("is smooth value noise in -1 to 1, equal to its hash at integers", () => {
    for (let x = -20; x < 20; x += 0.37) {
      const v = noise1(x);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(noise1(x + 0.001) - v)).toBeLessThan(0.01);
    }
    expect(noise1(3)).toBe(noise1(3));
    // Smoothstep between integers: halfway is the mean of the two ends.
    expect(noise1(3.5)).toBeCloseTo((noise1(3) + noise1(4)) / 2, 9);
    const ints = Array.from({ length: 10 }, (_, i) => noise1(i));
    expect(new Set(ints).size).toBeGreaterThan(5);
  });
});

describe("wispStrands", () => {
  const from = { x: 100, y: 500 };
  const to = { x: 100, y: 100 };
  const hw = 50;

  it("makes n strands of 13 points pinned to both ends", () => {
    const strands = wispStrands(from, to, hw, 0, 5);
    expect(strands).toHaveLength(5);
    for (const s of strands) {
      expect(s).toHaveLength(13);
      expect(s[0]).toEqual(from);
      expect(s[12]).toEqual(to);
    }
    expect(wispStrands(from, to, hw, 0, 3)).toHaveLength(3);
  });

  it("swings each point along the normal by 0.3 hw sin(pi u) noise1(7.3 s + 3 u - 0.0015 t)", () => {
    const t = 1000;
    const strands = wispStrands(from, to, hw, t, 2);
    expect(strands).toHaveLength(2);
    for (const [s, strand] of strands.entries()) {
      for (let k = 0; k <= 12; k++) {
        const u = k / 12;
        expect(strand[k].y).toBeCloseTo(500 - 400 * u, 6);
        // The way is straight up: the normal is along x, so the swing shows on x alone.
        expect(Math.abs(strand[k].x - 100)).toBeCloseTo(Math.abs(0.3 * hw * Math.sin(Math.PI * u) * noise1(7.3 * s + 3 * u - 0.0015 * t)), 6);
      }
    }
  });

  it("moves with time and differs per strand", () => {
    const a = wispStrands(from, to, hw, 0, 2);
    const b = wispStrands(from, to, hw, 500, 2);
    expect(a[0][6].x).not.toBeCloseTo(b[0][6].x, 3);
    expect(a[0][6].x).not.toBeCloseTo(a[1][6].x, 3);
  });

  it("collapses to the point when both ends meet", () => {
    const strands = wispStrands(from, from, hw, 0, 2);
    for (const p of strands[0]) expect(p).toEqual(from);
  });
});

describe("armJoints", () => {
  const shoulder = { x: 0, y: 0 };
  const cross = (a: { x: number; y: number }, b: { x: number; y: number }) => a.x * b.y - a.y * b.x;

  it("bends the elbow to the bend side and puts the wrist on a reachable target", () => {
    const up = armJoints(shoulder, { x: 10, y: 0 }, 10, 10, 1);
    expect(up.wrist.x).toBeCloseTo(10, 9);
    expect(up.wrist.y).toBeCloseTo(0, 9);
    expect(up.elbow.x).toBeCloseTo(5, 9);
    expect(up.elbow.y).toBeCloseTo(Math.sqrt(75), 9);
    const down = armJoints(shoulder, { x: 10, y: 0 }, 10, 10, -1);
    expect(down.elbow.y).toBeCloseTo(-Math.sqrt(75), 9);
  });

  it("keeps both bone lengths with unequal bones, at any angle", () => {
    const target = { x: -6, y: 9 };
    for (const bend of [1, -1]) {
      const { elbow, wrist } = armJoints(shoulder, target, 8, 5, bend);
      expect(Math.hypot(elbow.x, elbow.y)).toBeCloseTo(8, 9);
      expect(Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y)).toBeCloseTo(5, 9);
      expect(wrist.x).toBeCloseTo(-6, 9);
      expect(wrist.y).toBeCloseTo(9, 9);
      expect(Math.sign(cross(target, elbow))).toBe(bend);
    }
  });

  it("goes straight toward a target out of reach, the wrist at upper + fore", () => {
    const { elbow, wrist } = armJoints(shoulder, { x: 0, y: 30 }, 10, 10, 1);
    expect(elbow.x).toBeCloseTo(0, 9);
    expect(elbow.y).toBeCloseTo(10, 9);
    expect(wrist.x).toBeCloseTo(0, 9);
    expect(wrist.y).toBeCloseTo(20, 9);
  });

  it("is straight at exactly full reach", () => {
    const { elbow, wrist } = armJoints(shoulder, { x: 20, y: 0 }, 10, 10, 1);
    expect(elbow.x).toBeCloseTo(10, 6);
    expect(elbow.y).toBeCloseTo(0, 6);
    expect(wrist.x).toBeCloseTo(20, 6);
  });

  it("folds straight back when the target is closer than upper - fore, the wrist at that distance", () => {
    const { elbow, wrist } = armJoints(shoulder, { x: 3, y: 0 }, 10, 4, 1);
    expect(elbow.x).toBeCloseTo(10, 9);
    expect(elbow.y).toBeCloseTo(0, 9);
    expect(wrist.x).toBeCloseTo(6, 9);
    expect(wrist.y).toBeCloseTo(0, 9);
  });

  it("stays finite when the target is the shoulder", () => {
    const { elbow, wrist } = armJoints(shoulder, shoulder, 10, 10, 1);
    for (const v of [elbow.x, elbow.y, wrist.x, wrist.y]) expect(Number.isFinite(v)).toBe(true);
    expect(Math.hypot(elbow.x, elbow.y)).toBeCloseTo(10, 9);
  });
});

describe("handGrip", () => {
  it("closes over the last fifth of the reach, and stays closed once the soul is out", () => {
    expect(handGrip(0, 0)).toBe(0);
    expect(handGrip(0.8, 0)).toBe(0);
    expect(handGrip(0.9, 0)).toBeCloseTo(0.5, 9);
    expect(handGrip(1, 0)).toBeCloseTo(1, 9);
    expect(handGrip(0.2, 0.01)).toBe(1);
    expect(handGrip(0, 1)).toBe(1);
  });
});

describe("ONI_FACE", () => {
  it("is a closed symmetric outline of 24 points from the brow top to the chin", () => {
    expect(ONI_FACE).toHaveLength(24);
    expect(ONI_FACE[0].x).toBeCloseTo(0, 9);
    expect(ONI_FACE[0].y).toBeCloseTo(-0.85, 9);
    expect(ONI_FACE[12].x).toBeCloseTo(0, 9);
    expect(ONI_FACE[12].y).toBeCloseTo(1.3, 9);
    for (let k = 1; k < 12; k++) {
      expect(ONI_FACE[24 - k].x).toBeCloseTo(-ONI_FACE[k].x, 9);
      expect(ONI_FACE[24 - k].y).toBeCloseTo(ONI_FACE[k].y, 9);
    }
    const widest = Math.max(...ONI_FACE.map((p) => Math.abs(p.x)));
    expect(widest).toBeLessThanOrEqual(0.62);
    expect(widest).toBeGreaterThan(0.4);
    for (const p of ONI_FACE) {
      expect(p.y).toBeGreaterThanOrEqual(-0.85);
      expect(p.y).toBeLessThanOrEqual(1.3);
    }
  });
});

describe("ONI_HORN", () => {
  it("is the right horn outline from its base at (0.22, -0.7) to the tip at (0.74, -1.1) and back to (0.44, -0.68)", () => {
    const has = (x: number, y: number) => ONI_HORN.some((p) => Math.abs(p.x - x) < 1e-9 && Math.abs(p.y - y) < 1e-9);
    expect(has(0.22, -0.7)).toBe(true);
    expect(has(0.74, -1.1)).toBe(true);
    expect(has(0.44, -0.68)).toBe(true);
    expect(ONI_HORN.length).toBeGreaterThanOrEqual(8);
    for (const p of ONI_HORN) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.y).toBeGreaterThanOrEqual(-1.1);
      expect(p.y).toBeLessThanOrEqual(-0.68);
    }
  });
});

describe("veilTopEdge", () => {
  // The cloak hangs from the neck (1.5 hw below the head) to each held corner, sagging 0.8 hw between them.
  it("starts at the neck and ends at the corner", () => {
    expect(veilTopEdge(0, 4, 1.9)).toBe(1.5);
    expect(veilTopEdge(0.8, 4, 1.9)).toBe(1.5);
    expect(veilTopEdge(4, 4, 1.9)).toBeCloseTo(1.9, 9);
    expect(veilTopEdge(5, 4, 1.9)).toBeCloseTo(1.9, 9);
  });
  it("sags 0.8 below the straight line halfway out", () => {
    expect(veilTopEdge(2.4, 4, 1.9)).toBeCloseTo((1.5 + 1.9) / 2 + 0.8, 9);
  });
});

describe("beadChain", () => {
  // Chain k is slung across the cloak with ends at |x| = (0.9 + 0.7 k) * min(1, 0.85 out / 2.3), so all three
  // stay inside the held corners and apart even with the veil shut, hung 0.15 under the top edge, sagging
  // 0.5 + 0.35 k: on the oni, never the frame's height. Values worked out by hand from the spec.
  const cases: [number, number, number, number][] = [
    [0, 0, 0.5322, 1.65],
    [0, 1, 0.9461, 2.0174],
    [0, 2, 1.36, 3.485],
    [1, 0, 0.9, 1.6526],
    [1, 1, 1.6, 1.7975],
    [1, 2, 2.3, 2.0667],
  ];
  it.each(cases)("veil %d chain %d ends at x %f, y %f", (veil, k, x, y) => {
    const c = beadChain(k, veil);
    expect(c.from.x).toBeCloseTo(-x, 3);
    expect(c.to.x).toBeCloseTo(x, 3);
    expect(c.from.y).toBeCloseTo(y, 3);
    expect(c.to.y).toBeCloseTo(y, 3);
    expect(c.sag).toBeCloseTo(0.5 + 0.35 * k, 9);
  });
});

describe("cornerArm", () => {
  const head = { x: 500, y: 200 };
  it("reaches from the shoulder to grip the veil corner, elbow raised, bones 0.55 of the reach", () => {
    for (const veil of [0, 0.5, 1]) {
      for (const sway of [-1, 1]) {
        veilCorners(veil, sway).forEach((c, i) => {
          const side = i ? 1 : -1;
          const corner = { x: head.x + c.x * 50, y: head.y + c.y * 50 };
          const { shoulder, elbow, wrist } = cornerArm(head, 50, corner, side);
          expect(shoulder).toEqual({ x: 500 + side * 0.9 * 50, y: 200 + 1.6 * 50 });
          expect(wrist.x).toBeCloseTo(corner.x, 6);
          expect(wrist.y).toBeCloseTo(corner.y, 6);
          const reach = Math.hypot(corner.x - shoulder.x, corner.y - shoulder.y);
          expect(Math.hypot(elbow.x - shoulder.x, elbow.y - shoulder.y)).toBeCloseTo(0.55 * reach, 6);
          expect(Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y)).toBeCloseTo(0.55 * reach, 6);
          // Raised: the elbow sits above the straight shoulder-to-corner line.
          expect(elbow.y).toBeLessThan((shoulder.y + corner.y) / 2);
        });
      }
    }
  });
});

describe("veilCorners", () => {
  it("spreads the held corners out and up with the veil, swaying in opposition, in head units", () => {
    const [l0, r0] = veilCorners(0, 0);
    expect(l0).toEqual({ x: -1.6, y: 3.2 });
    expect(r0).toEqual({ x: 1.6, y: 3.2 });
    const [l1, r1] = veilCorners(1, 1);
    expect(l1.x).toBeCloseTo(-5.6, 9);
    expect(r1.x).toBeCloseTo(5.6, 9);
    expect(l1.y).toBeCloseTo(1.0 + 0.15, 9);
    expect(r1.y).toBeCloseTo(1.0 - 0.15, 9);
  });
});

describe("hairStrand", () => {
  it("roots each strand on the scalp ellipse, in head units", () => {
    for (let i = 0; i < 28; i++) {
      const { root } = hairStrand(i, 28, 0);
      const a = Math.PI * (0.02 + (0.96 * i) / 27);
      expect(root.x).toBeCloseTo(-Math.cos(a) * 0.55, 9);
      expect(root.y).toBeCloseTo(-0.35 - Math.sin(a) * 0.75, 9);
    }
  });

  it("flies the top strands out and up and lets the side strands fall", () => {
    const top = hairStrand(14, 28, 0);
    expect(top.tip.y).toBeLessThan(top.root.y);
    for (const i of [0, 27]) {
      const side = hairStrand(i, 28, 0);
      expect(side.tip.y - side.root.y).toBeGreaterThan(2);
    }
  });

  it("sways only its tip, by up to 0.25 head widths either way, with time", () => {
    for (let i = 0; i < 28; i++) {
      const a = hairStrand(i, 28, 0);
      const b = hairStrand(i, 28, 1000);
      expect(Math.abs(a.tip.x - b.tip.x)).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(b.root).toEqual(a.root);
      expect(b.bend).toEqual(a.bend);
      expect(a.tip.y - b.tip.y).toBeCloseTo(0, 9);
    }
    const moved = Array.from({ length: 28 }, (_, i) => Math.abs(hairStrand(i, 28, 0).tip.x - hairStrand(i, 28, 1000).tip.x));
    expect(Math.max(...moved)).toBeGreaterThan(0.1);
  });

  it("spreads 16 strands over the same arc in lite", () => {
    expect(hairStrand(0, 16, 0).root).toEqual(hairStrand(0, 28, 0).root);
    expect(hairStrand(15, 16, 0).root.x).toBeCloseTo(hairStrand(27, 28, 0).root.x, 9);
    expect(hairStrand(1, 16, 0).root.x).toBeGreaterThan(hairStrand(1, 28, 0).root.x);
  });
});

describe("armShoulders", () => {
  const hood = { x: 500, y: 100 };
  it("starts four arms inside the veil: the shoulders and the veil sides, in pixels about the head", () => {
    expect(armShoulders(hood, 10, false)).toEqual([
      { x: 491, y: 116 },
      { x: 509, y: 116 },
      { x: 486, y: 125 },
      { x: 514, y: 125 },
    ]);
  });
  it("keeps the shoulders only in lite", () => {
    expect(armShoulders(hood, 10, true)).toEqual([
      { x: 491, y: 116 },
      { x: 509, y: 116 },
    ]);
  });
});

// Decided in Meet, 2026-12-12: the soul cut-out (the person at 0.7, held by its chest) put its head on the
// oni's. It shrinks as it travels, so it ends whole in the belly: its head 0.9 hw above its chest.
describe("soul cut-out", () => {
  const W = 1280;
  const H = 720;
  const box = { x0: 100, y0: 100, x1: 300, y1: 500 };
  it("knows the top of the head: a face height above the chin, or the box top", () => {
    expect(reaperAnchors({ chinX: 210, chinY: 220, height: 100 }, box, W, H)!.top).toBe(120);
    expect(reaperAnchors(null, box, W, H)!.top).toBe(100);
  });
  it("leaves at 0.7 and ends with its head 0.9 hw above its chest", () => {
    // Chest 340, head top 120: 220 px tall, hw 73.44.
    expect(soulScale(0, 340, 120, 73.44)).toBe(0.7);
    expect(soulScale(1, 340, 120, 73.44)).toBeCloseTo((0.9 * 73.44) / 220, 9);
    // A top at or below the chest (bad landmarks) keeps the starting size.
    expect(soulScale(1, 100, 120, 10)).toBe(0.7);
    expect(soulScale(1, 100, 100, 10)).toBe(0.7);
    expect(soulScale(0.5, 340, 120, 73.44)).toBeCloseTo((0.7 + (0.9 * 73.44) / 220) / 2, 9);
  });
  it("never grows past 0.7, and clamps the progress", () => {
    expect(soulScale(1, 340, 300, 73.44)).toBe(0.7);
    expect(soulScale(2, 340, 120, 73.44)).toBeCloseTo((0.9 * 73.44) / 220, 9);
    expect(soulScale(-1, 340, 120, 73.44)).toBe(0.7);
  });
});
