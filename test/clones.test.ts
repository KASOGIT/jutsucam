import { describe, expect, it } from "vitest";
import { activeJutsu, canStart, cloneLayout, createCloneController, cutoutAlpha, personBox, pickDelayed } from "../src/core/clones";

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
    expect(canStart("vortexVanish" as never, { plate: true, segmenter: true, hands: false, face: true })).toBe(true);
    expect(canStart("vortexVanish" as never, { plate: false, segmenter: true, hands: true, face: true })).toBe(false);
    expect(canStart("vortexVanish" as never, { plate: true, segmenter: false, hands: true, face: true })).toBe(false);
    expect(canStart("vortexVanish" as never, { plate: true, segmenter: true, hands: true, face: false })).toBe(false);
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

  it("is off in IDLE", () => {
    expect(run([["IDLE", 0]])[0]).toEqual({ segmenter: false, alpha: 0, chakra: 0, puffMs: null });
  });

  it("builds the chakra over the 1 s charge with no clones yet", () => {
    const [a, b, c] = run([["CHARGING", 1000], ["CHARGING", 1500], ["CHARGING", 2500]]);
    expect(a).toEqual({ segmenter: true, alpha: 0, chakra: 0, puffMs: null });
    expect(b.chakra).toBeCloseTo(0.5);
    expect(c.chakra).toBe(1);
  });

  it("puffs on entering VANISH, shows the clones from 150 ms and drops the chakra over 300 ms", () => {
    const [, a, b, c, d] = run([["CHARGING", 0], ["VANISH", 1000], ["VANISH", 1149], ["VANISH", 1150], ["VANISH", 1700]]);
    expect(a).toEqual({ segmenter: true, alpha: 0, chakra: 1, puffMs: 0 });
    expect(b.alpha).toBe(0);
    expect(b.chakra).toBeCloseTo(1 - 149 / 300);
    expect(c.alpha).toBe(1);
    expect(c.chakra).toBeCloseTo(0.5);
    expect(d).toEqual({ segmenter: true, alpha: 1, chakra: 0, puffMs: null });
    expect(run([["VANISH", 0], ["VANISH", 699]])[1].puffMs).toBe(699);
  });

  it("keeps the clones through VANISHED", () => {
    expect(run([["VANISHED", 0]])[0]).toEqual({ segmenter: true, alpha: 1, chakra: 0, puffMs: null });
  });

  it("pops them on entering REAPPEAR: gone from 150 ms, segmenter off with them", () => {
    const [, a, b, c] = run([["VANISHED", 0], ["REAPPEAR", 5000], ["REAPPEAR", 5149], ["REAPPEAR", 5150]]);
    expect(a).toEqual({ segmenter: true, alpha: 1, chakra: 0, puffMs: 0 });
    expect(b.alpha).toBe(1);
    expect(c).toEqual({ segmenter: false, alpha: 0, chakra: 0, puffMs: 150 });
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

  it("puts the clones 1.2 body widths out, at 0.85 scale about the person's foot, 4% lower", () => {
    const [left, right] = cloneLayout(box(0.4, 0.6), 1000, 500);
    expect(left.dx).toBeCloseTo(-240);
    expect(right.dx).toBeCloseTo(240);
    for (const c of [left, right]) {
      expect([c.dy, c.scale, c.anchorY]).toEqual([20, 0.85, 500]);
      expect(c.anchorX).toBeCloseTo(500);
    }
  });

  it("pulls a clone in so at least 80% of it shows", () => {
    const [l, r] = cloneLayout(box(0.25, 0.75), 1000, 500);
    expect(l.dx).toBeCloseTo(-372.5);
    expect(r.dx).toBeCloseTo(372.5);
    const [l2, r2] = cloneLayout(box(0.6, 0.9), 1000, 500);
    expect(l2.dx).toBeCloseTo(-360);
    expect(r2.dx).toBeCloseTo(173.5);
  });

  it("keeps a clone almost on the person when they touch the frame edge", () => {
    const [l, r] = cloneLayout(box(0.9, 1), 1000, 500);
    expect(r.dx).toBeCloseTo(24.5);
    expect(l.dx).toBeCloseTo(-120);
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
