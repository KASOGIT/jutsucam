import { describe, expect, it } from "vitest";
import { steadyBox, activeJutsu, CLONE_SHADOW, CLONE_TONE, cloneShadow, followLayout, revealAlpha, toneClone, canStart, cloneLayout, createCloneController, cutoutAlpha, personBox, pickDelayed } from "../src/core/clones";

describe("activeJutsu", () => {
  it("follows the selection in IDLE and keeps the latched jutsu during an effect", () => {
    expect(activeJutsu("crowVanish", "IDLE", "shadowClones")).toBe("shadowClones");
    for (const state of ["CHARGING", "VANISH", "VANISHED", "REAPPEAR"] as const) {
      expect(activeJutsu("crowVanish", state, "shadowClones")).toBe("crowVanish");
    }
  });
});

describe("canStart", () => {
  const none = { plate: false, segmenter: false, hands: false, face: false };
  it("needs the plate for the crow vanish, the segmenter for the clones and the hand model for the blade", () => {
    expect(canStart("crowVanish", { ...none, plate: true })).toBe(true);
    expect(canStart("crowVanish", { plate: false, segmenter: true, hands: true, face: true })).toBe(false);
    expect(canStart("shadowClones", { ...none, segmenter: true })).toBe(true);
    expect(canStart("shadowClones", { plate: true, segmenter: false, hands: true, face: true })).toBe(false);
    expect(canStart("lightningBlade", { ...none, hands: true })).toBe(true);
    expect(canStart("lightningBlade", { plate: true, segmenter: true, hands: false, face: true })).toBe(false);
  });

  it("needs the plate only for the substitution", () => {
    expect(canStart("substitution", { ...none, plate: true })).toBe(true);
    expect(canStart("substitution", { plate: false, segmenter: true, hands: true, face: true })).toBe(false);
  });

  it("needs the face model only for the fireball", () => {
    expect(canStart("fireball", { ...none, face: true })).toBe(true);
    expect(canStart("fireball", { plate: true, segmenter: true, hands: true, face: false })).toBe(false);
  });

  it("needs the hands and the empty room for the dust cube", () => {
    expect(canStart("dustCube", { ...none, hands: true, plate: true })).toBe(true);
    expect(canStart("dustCube", { plate: false, segmenter: true, hands: true, face: true })).toBe(false);
    expect(canStart("dustCube", { plate: true, segmenter: true, hands: false, face: true })).toBe(false);
  });

  it("needs the segmenter, the face and the empty room for the vortex vanish", () => {
    expect(canStart("vortexVanish", { plate: true, segmenter: true, hands: false, face: true })).toBe(true);
    expect(canStart("vortexVanish", { plate: false, segmenter: true, hands: true, face: true })).toBe(false);
    expect(canStart("vortexVanish", { plate: true, segmenter: false, hands: true, face: true })).toBe(false);
    expect(canStart("vortexVanish", { plate: true, segmenter: true, hands: true, face: false })).toBe(false);
  });

  it("needs both the segmenter and the face model for the hologram", () => {
    expect(canStart("hologram", { ...none, segmenter: true, face: true })).toBe(true);
    expect(canStart("hologram", { plate: true, segmenter: false, hands: true, face: true })).toBe(false);
    expect(canStart("hologram", { plate: true, segmenter: true, hands: true, face: false })).toBe(false);
  });
});

describe("createCloneController", () => {
  const run = (steps: [Parameters<ReturnType<typeof createCloneController>["update"]>[0], number][]) => {
    const c = createCloneController();
    return steps.map(([state, t]) => c.update(state, t));
  };

  // Decided 2026-12-12 ("Smoke reveal"): the hard 150 ms step becomes a 300 ms reveal under the puff, with a
  // 1.05 swell; REAPPEAR fades them out over 300 ms.
  it("is off in IDLE", () => {
    expect(run([["IDLE", 0]])[0]).toEqual({ segmenter: false, alpha: 0, pop: 1, chakra: 0, puffMs: null });
  });

  it("builds the chakra over the 1 s charge with no clones yet", () => {
    const [a, b, c] = run([["CHARGING", 1000], ["CHARGING", 1500], ["CHARGING", 2500]]);
    expect(a).toEqual({ segmenter: true, alpha: 0, pop: 1, chakra: 0, puffMs: null });
    expect(b.chakra).toBeCloseTo(0.5);
    expect(c.chakra).toBe(1);
  });

  it("puffs on entering VANISH, reveals the clones from 150 to 450 ms with a swell, and drops the chakra over 300 ms", () => {
    const [, a, b, c, d, e] = run([["CHARGING", 0], ["VANISH", 1000], ["VANISH", 1150], ["VANISH", 1300], ["VANISH", 1450], ["VANISH", 1700]]);
    expect(a).toEqual({ segmenter: true, alpha: 0, pop: 1, chakra: 1, puffMs: 0 });
    expect(b.alpha).toBe(0);
    expect(b.chakra).toBeCloseTo(0.5);
    expect(c.alpha).toBeCloseTo(0.5);
    expect(c.pop).toBeCloseTo(1.05);
    expect(c.chakra).toBe(0);
    expect(d.alpha).toBe(1);
    expect(d.pop).toBeCloseTo(1);
    expect(e).toEqual({ segmenter: true, alpha: 1, pop: 1, chakra: 0, puffMs: null });
    expect(run([["VANISH", 0], ["VANISH", 699]])[1].puffMs).toBe(699);
  });

  it("keeps the clones through VANISHED", () => {
    expect(run([["VANISHED", 0]])[0]).toEqual({ segmenter: true, alpha: 1, pop: 1, chakra: 0, puffMs: null });
  });

  it("fades them out over 300 ms on entering REAPPEAR, segmenter off with them", () => {
    const [, a, b, c] = run([["VANISHED", 0], ["REAPPEAR", 5000], ["REAPPEAR", 5150], ["REAPPEAR", 5300]]);
    expect(a).toEqual({ segmenter: true, alpha: 1, pop: 1, chakra: 0, puffMs: 0 });
    expect(b.alpha).toBeCloseTo(0.5);
    expect(b.segmenter).toBe(true);
    expect(c).toEqual({ segmenter: false, alpha: 0, pop: 1, chakra: 0, puffMs: 300 });
  });
});

describe("revealAlpha", () => {
  it("shows nothing at reveal 0, whatever the noise", () => {
    expect(revealAlpha(0, 0, 0)).toBe(0);
    expect(revealAlpha(0, 1, 0)).toBe(0);
  });
  it("opens from the centre out with a noisy edge 0.15 soft", () => {
    expect(revealAlpha(0, 0, 0.5)).toBe(1);
    // 2 x 0.5 - 1 - 0.15 = -0.15.
    expect(revealAlpha(1, 0.5, 0.5)).toBe(0);
    // x = 0.075, half the soft edge.
    expect(revealAlpha(0.925, 0, 0.5)).toBeCloseTo(0.5, 9);
  });
  it("covers the whole box, corners and the worst noise, at 1", () => {
    expect(revealAlpha(Math.SQRT2, 1, 1)).toBe(1);
    // Fully revealed shows the whole clone, however far out (an arm past the box); eased in over the last tenth.
    expect(revealAlpha(5, 1, 1)).toBe(1);
    expect(revealAlpha(5, 1, 0.95)).toBeCloseTo(0.5, 9);
    expect(revealAlpha(5, 1, 0.9)).toBe(0);
  });
});

describe("clone look", () => {
  it("tones the near clone cooler and the far one warmer, at 0.9 contrast", () => {
    expect(CLONE_TONE).toEqual([
      { gain: [0.95, 0.98, 1.06], contrast: 0.9 },
      { gain: [1.06, 1.0, 0.94], contrast: 0.9 },
    ]);
    // ((1 - 0.5) x 0.9 + 0.5) x gain; mid grey stays mid grey before the gain.
    const near = toneClone([1, 0.5, 0], CLONE_TONE[0]);
    expect(near[0]).toBeCloseTo(0.95 * 0.95, 9);
    expect(near[1]).toBeCloseTo(0.5 * 0.98, 9);
    expect(near[2]).toBeCloseTo(0.05 * 1.06, 9);
    expect(toneClone([1, 1, 1], CLONE_TONE[1])[0]).toBe(1);
  });
  it("casts the shadow outward and down, 0.35 dark, read at mip 3", () => {
    expect(cloneShadow(-240, 1000, 500)).toEqual({ x: -25, y: 7.5 });
    expect(cloneShadow(240, 1000, 500)).toEqual({ x: 25, y: 7.5 });
    expect(CLONE_SHADOW).toEqual({ alpha: 0.35, lod: 3 });
  });
});

describe("followLayout", () => {
  const c = (dx: number, anchorX: number, scale = 0.85) => ({ dx, dy: 20, scale, anchorX, anchorY: 500 });
  it("starts on the target", () => {
    expect(followLayout(null, [c(-240, 500)], 33)).toEqual([c(-240, 500)]);
  });
  it("eases 1 - 1/e of the way in 250 ms, and not at all in 0", () => {
    const [got] = followLayout([c(0, 400)], [c(-100, 600)], 250);
    const k = 1 - Math.exp(-1);
    expect(got.dx).toBeCloseTo(-100 * k, 9);
    expect(got.anchorX).toBeCloseTo(400 + 200 * k, 9);
    expect(followLayout([c(0, 400)], [c(-100, 600)], 0)).toEqual([c(0, 400)]);
  });
  it("does not depend on the frame rate", () => {
    const once = followLayout([c(0, 400)], [c(-100, 600)], 250);
    const twice = followLayout(followLayout([c(0, 400)], [c(-100, 600)], 125), [c(-100, 600)], 125);
    expect(twice[0].dx).toBeCloseTo(once[0].dx, 9);
    expect(twice[0].anchorX).toBeCloseTo(once[0].anchorX, 9);
  });
  it("eases the vertical offset and the foot too", () => {
    const k = 1 - Math.exp(-1);
    const [got] = followLayout([{ dx: 0, dy: 0, scale: 0.85, anchorX: 400, anchorY: 400 }], [{ dx: 0, dy: 50, scale: 0.85, anchorX: 400, anchorY: 600 }], 250);
    expect(got.dy).toBeCloseTo(50 * k, 9);
    expect(got.anchorY).toBeCloseTo(400 + 200 * k, 9);
  });
  it("takes the scale from the target", () => {
    expect(followLayout([c(0, 400, 0.85)], [c(0, 400, 0.7)], 10)[0].scale).toBe(0.7);
  });
});

describe("personBox", () => {
  it("bounds the pixels at confidence 0.5 and up, normalized", () => {
    // 4x2: person at (1,0) and (2,1); 0.49 at (3,0) does not count.
    const m = new Float32Array([0, 0.5, 0, 0.49, 0, 0, 1, 0]);
    expect(personBox(m, 4, 2)).toEqual({ x0: 0.25, y0: 0, x1: 0.75, y1: 1 });
  });

  it("is null with no person", () => {
    expect(personBox(new Float32Array(4).fill(0.4), 2, 2)).toBeNull();
    expect(personBox(new Float32Array(0), 0, 0)).toBeNull();
  });
});

describe("cloneLayout", () => {
  const box = (x0: number, x1: number) => ({ x0, y0: 0.2, x1, y1: 1 });

  it("puts the clones 1.2 body widths out, at 0.75 scale about the person's foot, 4% lower", () => {
    const [left, right] = cloneLayout(box(0.4, 0.6), 1000, 500);
    expect(left.dx).toBeCloseTo(-240);
    expect(right.dx).toBeCloseTo(240);
    for (const c of [left, right]) {
      expect([c.dy, c.scale, c.anchorY]).toEqual([20, 0.75, 500]);
      expect(c.anchorX).toBeCloseTo(500);
    }
  });

  it("pulls a clone in so at least 80% of it shows", () => {
    const [l, r] = cloneLayout(box(0.25, 0.75), 1000, 500);
    expect(l.dx).toBeCloseTo(-387.5);
    expect(r.dx).toBeCloseTo(387.5);
    const [l2, r2] = cloneLayout(box(0.6, 0.9), 1000, 500);
    expect(l2.dx).toBeCloseTo(-360);
    expect(r2.dx).toBeCloseTo(182.5);
  });

  it("never puts a clone on the wrong side when the box runs past the frame", () => {
    const [l, r] = cloneLayout({ x0: 0.725, y0: 0.2, x1: 1.125, y1: 1 }, 1000, 500);
    expect(l.dx).toBeLessThan(0);
    expect(r.dx).toBe(0);
    const [l2] = cloneLayout({ x0: -0.125, y0: 0.2, x1: 0.275, y1: 1 }, 1000, 500);
    expect(Math.abs(l2.dx)).toBe(0);
  });
  it("keeps a clone almost on the person when they touch the frame edge", () => {
    const [l, r] = cloneLayout(box(0.9, 1), 1000, 500);
    expect(r.dx).toBeCloseTo(27.5);
    expect(l.dx).toBeCloseTo(-120);
  });
});

describe("steadyBox", () => {
  // 10x4 mask: a body in columns 2..4 on every row, and an arm out to column 9 on row 1.
  const mask = new Float32Array(40);
  for (let y = 0; y < 4; y++) for (let x = 2; x <= 4; x++) mask[y * 10 + x] = 1;
  for (let x = 5; x <= 9; x++) mask[10 + x] = 1;
  it("centres on the body's mass, not the bounding box, with the given width", () => {
    // 12 body pixels at x+0.5 = 2.5..4.5 (mean 3.5) and 5 arm pixels at 5.5..9.5 (mean 7.5): mean 3.5*12/17 + 7.5*5/17.
    const cx = (3.5 * 12 + 7.5 * 5) / 17 / 10;
    const b = steadyBox(mask, 10, 4, 0.3)!;
    expect((b.x0 + b.x1) / 2).toBeCloseTo(cx, 9);
    expect(b.x1 - b.x0).toBeCloseTo(0.3, 9);
    expect([b.y0, b.y1]).toEqual([0, 1]);
  });
  it("takes the bounding box width when none is given yet", () => {
    expect(steadyBox(mask, 10, 4, null)!.x1 - steadyBox(mask, 10, 4, null)!.x0).toBeCloseTo(0.8, 9);
  });
  it("is null with nobody", () => {
    expect(steadyBox(new Float32Array(40), 10, 4, 0.3)).toBeNull();
  });
});

describe("pickDelayed", () => {
  const stamps = [0, 33, 66, 100, 133, 166, 200, 233, 266, 300];

  it("takes the newest frame at least the delay old", () => {
    expect(pickDelayed(stamps, 300, 150)).toBe(4);
    expect(pickDelayed(stamps, 300, 300)).toBe(0);
    expect(pickDelayed(stamps, 300, 0)).toBe(9);
  });

  it("works on a ring that has wrapped, and skips empty slots", () => {
    expect(pickDelayed([400, 433, NaN, 300, 333, 366], 466, 100)).toBe(5);
    expect(pickDelayed([400, 433, NaN, 300, 333, 366], 466, 120)).toBe(4);
  });

  it("falls back to the oldest frame when none is old enough, and is null when empty", () => {
    expect(pickDelayed([200, 233, 266], 300, 150)).toBe(0);
    expect(pickDelayed([], 300, 150)).toBeNull();
    expect(pickDelayed([NaN, NaN], 300, 150)).toBeNull();
  });
});

describe("cutoutAlpha", () => {
  it("ramps from confidence 0.3 to 0.7, black RGB", () => {
    const a = cutoutAlpha(new Float32Array([0, 0.3, 0.5, 0.7, 1]));
    expect(Array.from(a).filter((_, i) => i % 4 === 3)).toEqual([0, 0, 128, 255, 255]);
    expect(Array.from(a).filter((_, i) => i % 4 !== 3).every((v) => v === 0)).toBe(true);
  });

  it("writes into the given buffer", () => {
    const out = new Uint8ClampedArray(4);
    expect(cutoutAlpha(new Float32Array([1]), out)).toBe(out);
  });
});
