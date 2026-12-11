import { describe, expect, it } from "vitest";
import { autoEndMs } from "../src/core/fireball";
import { createVortexController, maskOutline, pickPivot, ribbonAlpha, roomSwirl, spiralPoints, twirl, vortexParams } from "../src/core/vortex";

// Timeline from the plan: charge 1000 (mask in by 600); VANISH plate 0-200, twist and ribbons 200-1200, dot
// 200-1500, lines 0-1800, blades 200-1600, swirl peak 1200 flat by 2100; VANISHED holds the room; REAPPEAR dot
// 0-300, untwist 300-1300, live person 1300-1600, mask, lines, blades and swirl gone by 2000.
describe("createVortexController", () => {
  const at = (path: [string, number][]) => {
    const c = createVortexController();
    let step = c.update("IDLE", 0);
    for (const [state, t] of path) step = c.update(state as never, t);
    return step;
  };
  const vanish = (e: number) => at([["VANISH", 0], ["VANISH", e]]);
  const reappear = (e: number) => at([["REAPPEAR", 0], ["REAPPEAR", e]]);
  const off = { face: false, mask: 0, plate: 0, dark: 0, twist: 0, ribbons: 0, dot: 0, lines: 0, blades: 0, swirl: 0 };

  it("is off and runs no face model when idle", () => {
    expect(at([])).toEqual(off);
  });

  it("runs the face model and fades the mask in over the first 600 ms of the charge", () => {
    expect(at([["CHARGING", 0]])).toEqual({ ...off, face: true });
    expect(at([["CHARGING", 0], ["CHARGING", 300]])).toEqual({ ...off, face: true, mask: 0.5 });
    expect(at([["CHARGING", 0], ["CHARGING", 600]]).mask).toBe(1);
    expect(at([["CHARGING", 0], ["CHARGING", 1000]]).mask).toBe(1);
  });

  it("puts the room under the person and half darkens them over the first 200 ms of VANISH", () => {
    expect(vanish(0)).toEqual({ ...off, mask: 1 });
    expect(vanish(100).plate).toBeCloseTo(0.5, 6);
    expect(vanish(100).dark).toBeCloseTo(0.25, 6);
    expect(vanish(100).lines).toBeCloseTo(0.5, 6);
    expect(vanish(199).twist).toBe(0);
    expect(vanish(200).plate).toBe(1);
    expect(vanish(200).dark).toBeCloseTo(0.5, 6);
    expect(vanish(300).face).toBe(false);
  });

  it("twists the person into ribbons and darkens them fully from 200 to 1200 ms", () => {
    expect(vanish(700).twist).toBeCloseTo(0.5, 6);
    expect(vanish(700).ribbons).toBeCloseTo(0.5, 6);
    expect(vanish(700).dark).toBeCloseTo(0.75, 6);
    expect(vanish(1200).twist).toBe(1);
    expect(vanish(1200).ribbons).toBe(1);
    expect(vanish(1200).dark).toBe(1);
  });

  it("opens the dot from 200 to 500 ms and closes it from 1200 to 1500 ms", () => {
    expect(vanish(200).dot).toBe(0);
    expect(vanish(350).dot).toBeCloseTo(0.5, 6);
    expect(vanish(1199).dot).toBe(1);
    expect(vanish(1350).dot).toBeCloseTo(0.5, 6);
    expect(vanish(1500).dot).toBe(0);
  });

  it("shows the ink lines until 1800 ms and the blades from 200 to 1600 ms", () => {
    expect(vanish(1000).lines).toBe(1);
    expect(vanish(1650).lines).toBeCloseTo(0.5, 6);
    expect(vanish(1800).lines).toBe(0);
    expect(vanish(200).blades).toBe(0);
    expect(vanish(300).blades).toBeCloseTo(0.5, 6);
    expect(vanish(1000).blades).toBe(1);
    expect(vanish(1450).blades).toBeCloseTo(0.5, 6);
    expect(vanish(1600).blades).toBe(0);
  });

  it("swirls the room up to 1200 ms and settles it by 2100 ms, then holds the plain room", () => {
    expect(vanish(600).swirl).toBeCloseTo(0.5, 6);
    expect(vanish(1200).swirl).toBe(1);
    expect(vanish(1650).swirl).toBeCloseTo(0.5, 6);
    expect(vanish(2100).swirl).toBe(0);
    expect(vanish(2500)).toEqual({ ...off, mask: 1, plate: 1, dark: 1, twist: 1, ribbons: 1 });
  });

  it("holds the empty room while gone, without the face model", () => {
    const step = { ...off, mask: 1, plate: 1, dark: 1, twist: 1, ribbons: 1 };
    expect(at([["VANISHED", 0]])).toEqual(step);
    expect(at([["VANISHED", 0], ["VANISHED", 60000]])).toEqual(step);
  });

  it("reopens the dot and brings back the lines, blades and swirl over the first 300 ms of REAPPEAR", () => {
    expect(reappear(0)).toEqual({ ...off, face: true, mask: 1, plate: 1, dark: 1, twist: 1, ribbons: 1 });
    const mid = reappear(150);
    expect(mid.dot).toBeCloseTo(0.5, 6);
    expect(mid.lines).toBeCloseTo(0.5, 6);
    expect(mid.blades).toBeCloseTo(0.5, 6);
    expect(mid.swirl).toBeCloseTo(0.5, 6);
    expect(mid.twist).toBe(1);
  });

  it("untwists the person from 300 to 1300 ms while the dot closes from 1000", () => {
    expect(reappear(800).twist).toBeCloseTo(0.5, 6);
    expect(reappear(800).ribbons).toBeCloseTo(0.5, 6);
    expect(reappear(800).dark).toBeCloseTo(0.5, 6);
    expect(reappear(1000).dot).toBe(1);
    expect(reappear(1150).dot).toBeCloseTo(0.5, 6);
    expect(reappear(1300).twist).toBe(0);
    expect(reappear(1300).dot).toBe(0);
  });

  it("crossfades to the live person from 1300 to 1600 ms, then fades the rest by 2000 ms", () => {
    expect(reappear(1300).plate).toBe(1);
    expect(reappear(1450).plate).toBeCloseTo(0.5, 6);
    expect(reappear(1600).plate).toBe(0);
    expect(reappear(1600).mask).toBe(1);
    expect(reappear(1800).mask).toBeCloseTo(0.5, 6);
    expect(reappear(1800).lines).toBeCloseTo(0.5, 6);
    expect(reappear(1800).swirl).toBeCloseTo(0.5, 6);
    expect(reappear(2000)).toEqual({ ...off, face: true });
  });

  it("waits for the gesture to come back", () => {
    expect(autoEndMs("vortexVanish")).toBeNull();
  });
});

describe("twirl", () => {
  const c = { x: 100, y: 100 };
  const angleOf = (p: { x: number; y: number }) => Math.atan2(p.y - c.y, p.x - c.x);

  it("keeps the centre in place", () => {
    expect(twirl(c, c, 50, Math.PI, 0.5)).toEqual(c);
  });

  it("leaves points at and beyond the radius alone", () => {
    expect(twirl({ x: 150, y: 100 }, c, 50, Math.PI, 0.5)).toEqual({ x: 150, y: 100 });
    expect(twirl({ x: 100, y: 180 }, c, 50, Math.PI, 0.5)).toEqual({ x: 100, y: 180 });
  });

  it("is the identity with no angle and no pinch", () => {
    const p = twirl({ x: 120, y: 90 }, c, 50, 0, 0);
    expect(p.x).toBeCloseTo(120, 9);
    expect(p.y).toBeCloseTo(90, 9);
  });

  it("turns a quarter of the angle at half the radius, keeping the distance without pinch", () => {
    const p = twirl({ x: 125, y: 100 }, c, 50, Math.PI, 0);
    expect(angleOf(p)).toBeCloseTo(Math.PI / 4, 9);
    expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeCloseTo(25, 9);
  });

  it("samples further out with pinch, so the image is pulled in: 1.25 x at half the radius for pinch 0.5", () => {
    const p = twirl({ x: 125, y: 100 }, c, 50, 0, 0.5);
    expect(p.x).toBeCloseTo(131.25, 9);
    expect(p.y).toBeCloseTo(100, 9);
  });
});

describe("ribbonAlpha", () => {
  const ring = Array.from({ length: 72 }, (_, i) => [50 * Math.cos((i * Math.PI) / 36), 50 * Math.sin((i * Math.PI) / 36)]);

  it("keeps everything at threshold 0 and nothing at 1", () => {
    for (const [dx, dy] of ring) {
      expect(ribbonAlpha(dx, dy, 0)).toBe(1);
      expect(ribbonAlpha(dx, dy, 1)).toBe(0);
    }
  });

  it("splits the person into ribbons in between", () => {
    const alphas = ring.map(([dx, dy]) => ribbonAlpha(dx, dy, 0.5));
    expect(alphas.some((a) => a === 1)).toBe(true);
    expect(alphas.some((a) => a === 0)).toBe(true);
  });

  it("follows 5 spiral arms: the band on the x axis at r = 1 is fully on, a tenth of a turn away fully off", () => {
    expect(ribbonAlpha(1, 0, 0.8)).toBe(1);
    expect(ribbonAlpha(Math.cos(Math.PI / 5), Math.sin(Math.PI / 5), 0.8)).toBe(0);
  });
});

describe("pickPivot", () => {
  const eye = (x: number) => ({ x, y: 50, radius: 4, alpha: 1, contour: [] });

  it("takes the person's left eye, the second one", () => {
    expect(pickPivot([eye(10), eye(90)])).toEqual({ x: 90, y: 50, radius: 4 });
  });

  it("gives null without both eyes", () => {
    expect(pickPivot([])).toBeNull();
    expect(pickPivot([eye(10)])).toBeNull();
  });
});

describe("spiralPoints", () => {
  const near = (p: { x: number; y: number }, x: number, y: number) => {
    expect(p.x).toBeCloseTo(x, 9);
    expect(p.y).toBeCloseTo(y, 9);
  };

  it("runs steps + 1 points from the inner to the outer radius over the turns", () => {
    const pts = spiralPoints({ x: 0, y: 0 }, 10, 50, 2, 8);
    expect(pts).toHaveLength(9);
    near(pts[0], 10, 0);
    near(pts[1], 0, 15);
    near(pts[4], 30, 0);
    near(pts[8], 50, 0);
  });

  it("starts at the phase angle", () => {
    near(spiralPoints({ x: 5, y: 5 }, 10, 50, 1, 4, Math.PI / 2)[0], 5, 15);
  });
});

describe("maskOutline", () => {
  const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  const landmarks = Array.from({ length: 478 }, (_, i) => ({ x: i, y: 50 }));
  landmarks[10] = { x: 10, y: 0 };
  landmarks[152] = { x: 152, y: 100 };
  landmarks[377] = { x: 377, y: 95 };
  landmarks[148] = { x: 148, y: 95 };

  it("follows the 36 face oval points in order, with the chin pushed down into a point", () => {
    const out = maskOutline(landmarks);
    expect(out).toHaveLength(36);
    expect(out.map((p) => p.x)).toEqual(OVAL);
    expect(out[0]).toEqual({ x: 10, y: 0 });
    expect(out[18].y).toBeCloseTo(108, 9);
    expect(out[17].y).toBeCloseTo(99, 9);
    expect(out[19].y).toBeCloseTo(99, 9);
    expect(out[1].y).toBe(50);
  });
});

describe("vortexParams", () => {
  const step = { face: false, mask: 1, plate: 1, dark: 0.4, twist: 0.5, ribbons: 0.3, dot: 0.7, lines: 1, blades: 1, swirl: 0.2 };
  it("scales the swirls to the frame diagonal and the step", () => {
    const p = vortexParams(step, 1000, 300, 400);
    expect(p.roomR).toBeCloseTo(375);
    expect(p.roomTurn).toBeCloseTo(0.9);
    expect(p.roomAlpha).toBeCloseTo(0.8);
    expect(p.waveK).toBeCloseTo((2 * Math.PI) / 40);
    expect(p.wavePhase).toBeCloseTo(6);
    expect(p.waveTurn).toBeCloseTo(0.05);
    expect(p.waveLight).toBeCloseTo(0.056);
    expect(p.personR).toBeCloseTo(750);
    expect(p.personTurn).toBeCloseTo(2 * Math.PI);
    expect(p.pinch).toBeCloseTo(0.485);
    expect(p.shade).toBeCloseTo(0.66);
    expect(p.ribbons).toBe(0.3);
    expect(p.core).toBe(0.7);
  });
  it("caps the room alpha at 1 and is still at rest", () => {
    expect(vortexParams({ ...step, swirl: 0.5 }, 0, 300, 400).roomAlpha).toBe(1);
    const rest = vortexParams({ ...step, swirl: 0, twist: 0, dark: 0 }, 0, 300, 400);
    expect(rest.roomTurn).toBe(0);
    expect(rest.personTurn).toBe(0);
    expect(rest.pinch).toBe(0);
    expect(rest.shade).toBe(1);
  });
});

describe("roomSwirl", () => {
  const c = { x: 100, y: 100 };
  it("leaves the centre and points at or past the radius alone", () => {
    expect(roomSwirl(c, c, 50, 3, 0.2, 0.1, 0)).toEqual(c);
    expect(roomSwirl({ x: 150, y: 100 }, c, 50, 3, 0.2, 0.1, 0)).toEqual({ x: 150, y: 100 });
  });
  it("turns by a quarter of the angle at half the radius, keeping the distance", () => {
    const q = roomSwirl({ x: 125, y: 100 }, c, 50, Math.PI, 0, 0.1, 0);
    expect(q.x).toBeCloseTo(100 + 25 * Math.cos(Math.PI / 4));
    expect(q.y).toBeCloseTo(100 + 25 * Math.sin(Math.PI / 4));
  });
  it("adds the wave: sin(r k - phase) times the wave turn", () => {
    // r = 25, k = pi / 50: sin(pi / 2) = 1, so the turn is (0 + 2) / 4 = 0.5 rad.
    const q = roomSwirl({ x: 125, y: 100 }, c, 50, 0, 2, Math.PI / 50, 0);
    expect(q.x).toBeCloseTo(100 + 25 * Math.cos(0.5));
    expect(q.y).toBeCloseTo(100 + 25 * Math.sin(0.5));
  });
});
