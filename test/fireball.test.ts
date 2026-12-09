import { describe, expect, it } from "vitest";
import { autoEndMs, createFireballController, emberFrame, fireballBall, launchPoint, mouthAnchor } from "../src/core/fireball";
import type { VanishState } from "../src/core/vanishStateMachine";

// Enter `state` at 1000, then read the step `elapsed` ms later.
const stepAt = (state: VanishState, elapsed: number) => {
  const c = createFireballController();
  c.update(state, 1000);
  return c.update(state, 1000 + elapsed);
};

describe("createFireballController", () => {
  it("is off in IDLE", () => {
    expect(stepAt("IDLE", 500)).toEqual({ face: false, charge: 0, flight: 0, burn: 0, smoke: 0, puffMs: null });
  });

  it("runs the face model and builds the charge over 1 s", () => {
    expect(stepAt("CHARGING", 0)).toEqual({ face: true, charge: 0, flight: 0, burn: 0, smoke: 0, puffMs: null });
    expect(stepAt("CHARGING", 500).charge).toBe(0.5);
    expect(stepAt("CHARGING", 1000).charge).toBe(1);
    expect(stepAt("CHARGING", 1400).charge).toBe(1);
  });

  it("flies the ball for 1.5 s with the face model off, then burns", () => {
    expect(stepAt("VANISH", 0)).toEqual({ face: false, charge: 0, flight: 0, burn: 0, smoke: 0, puffMs: null });
    expect(stepAt("VANISH", 750).flight).toBe(0.5);
    expect(stepAt("VANISH", 1499).burn).toBe(0);
    expect(stepAt("VANISH", 1500)).toEqual({ face: false, charge: 0, flight: 1, burn: 1, smoke: 0, puffMs: null });
    expect(stepAt("VANISH", 2400).flight).toBe(1);
  });

  it("keeps the frame burning in VANISHED", () => {
    expect(stepAt("VANISHED", 2000)).toEqual({ face: false, charge: 0, flight: 1, burn: 1, smoke: 0, puffMs: null });
  });

  it("fades the fire in 600 ms and the smoke in 2 s, with puffs for the first 700 ms", () => {
    expect(stepAt("REAPPEAR", 0)).toEqual({ face: false, charge: 0, flight: 1, burn: 1, smoke: 1, puffMs: 0 });
    expect(stepAt("REAPPEAR", 300).burn).toBe(0.5);
    expect(stepAt("REAPPEAR", 600).burn).toBe(0);
    expect(stepAt("REAPPEAR", 900).burn).toBe(0);
    expect(stepAt("REAPPEAR", 1000).smoke).toBe(0.5);
    expect(stepAt("REAPPEAR", 699).puffMs).toBe(699);
    expect(stepAt("REAPPEAR", 700).puffMs).toBeNull();
  });
});

describe("autoEndMs", () => {
  it("ends the fireball after 3 s of burning and leaves the other jutsus to the gesture", () => {
    expect(autoEndMs("fireball")).toBe(3000);
    for (const jutsu of ["crowVanish", "shadowClones", "lightningBlade", "substitution"] as const) expect(autoEndMs(jutsu)).toBeNull();
  });
});

describe("mouthAnchor", () => {
  const face = (n: number) => {
    const points = Array.from({ length: n }, () => ({ x: 0, y: 0 }));
    points[13] = { x: 0.5, y: 0.58 };
    points[14] = { x: 0.5, y: 0.62 };
    points[61] = { x: 0.45, y: 0.6 };
    points[291] = { x: 0.55, y: 0.6 };
    return points;
  };

  it("centres on the lips, sized by the mouth corners, in pixels", () => {
    const a = mouthAnchor(face(478), 1000, 500)!;
    expect(a.x).toBeCloseTo(500, 6);
    expect(a.y).toBeCloseTo(300, 6);
    expect(a.r).toBeCloseTo(100, 6);
  });

  it("is null with no face or an incomplete mesh", () => {
    expect(mouthAnchor(null, 1000, 500)).toBeNull();
    expect(mouthAnchor(face(477), 1000, 500)).toBeNull();
    expect(mouthAnchor([], 1000, 500)).toBeNull();
  });
});

describe("launchPoint", () => {
  it("launches from the last mouth seen", () => {
    expect(launchPoint({ x: 10, y: 20, r: 30 }, 1000, 500)).toEqual({ x: 10, y: 20, r: 30 });
  });

  it("falls back to the centre, low, when the mouth was never seen", () => {
    expect(launchPoint(null, 1000, 500)).toEqual({ x: 500, y: 300, r: 80 });
  });
});

describe("fireballBall", () => {
  const origin = { x: 100, y: 150, r: 187.5 };
  const close = (a: { x: number; y: number; r: number }, b: { x: number; y: number; r: number }) => {
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.y).toBeCloseTo(b.y, 6);
    expect(a.r).toBeCloseTo(b.r, 6);
  };

  it("starts at the mouth", () => close(fireballBall(origin, 800, 600, 0), origin));

  it("grows geometrically and drifts to the centre in step with its size", () => close(fireballBall(origin, 800, 600, 0.5), { x: 200, y: 200, r: 375 }));

  it("ends centred, covering the frame", () => close(fireballBall(origin, 800, 600, 1), { x: 400, y: 300, r: 750 }));

  it("stays finite from a zero-size mouth", () => {
    const b = fireballBall({ x: 100, y: 150, r: 0 }, 800, 600, 0.5);
    expect([b.x, b.y, b.r].every(Number.isFinite)).toBe(true);
  });
});

describe("emberFrame", () => {
  const ember = { start: { x: 800, y: 300 }, mouth: { x: 500, y: 300 } };

  it("is drawn into the mouth, accelerating and brightening", () => {
    expect(emberFrame(ember, 0)).toEqual({ x: 800, y: 300, alpha: 0 });
    expect(emberFrame(ember, 250)).toEqual({ x: 725, y: 300, alpha: 0.5 });
  });

  it("is gone after 500 ms and before it is born", () => {
    expect(emberFrame(ember, 499)).not.toBeNull();
    expect(emberFrame(ember, 500)).toBeNull();
    expect(emberFrame(ember, -1)).toBeNull();
  });
});
