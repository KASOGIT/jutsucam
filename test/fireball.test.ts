import { describe, expect, it } from "vitest";
import { autoEndMs, breathFire, burstFrame, castMode, createFireballController, detachedBall, edgePoint, emberFrame, fireballBall, headAim, launchPoint, mouthAnchor } from "../src/core/fireball";
import type { VanishState } from "../src/core/vanishStateMachine";

// Enter `state` at 1000, then read the step `elapsed` ms later.
const stepAt = (state: VanishState, elapsed: number) => {
  const c = createFireballController();
  c.update(state, 1000);
  return c.update(state, 1000 + elapsed);
};

describe("createFireballController", () => {
  const off = { face: false, charge: 0, jet: 0, flight: 0, burst: 0, smoke: 0, puffMs: null };

  it("is off in IDLE", () => {
    expect(stepAt("IDLE", 500)).toEqual(off);
  });

  it("runs the face model and builds the charge over 1 s", () => {
    expect(stepAt("CHARGING", 0)).toEqual({ ...off, face: true });
    expect(stepAt("CHARGING", 500).charge).toBe(0.5);
    expect(stepAt("CHARGING", 1000).charge).toBe(1);
    expect(stepAt("CHARGING", 1400).charge).toBe(1);
  });

  it("grows the jet for 0.8 s, following the head", () => {
    expect(stepAt("VANISH", 0)).toEqual({ ...off, face: true });
    expect(stepAt("VANISH", 400)).toEqual({ ...off, face: true, jet: 0.5 });
    expect(stepAt("VANISH", 800)).toEqual({ ...off, face: true, jet: 1 });
  });

  it("then flies the ball off for 0.6 s", () => {
    expect(stepAt("VANISH", 1100)).toEqual({ ...off, face: true, jet: 1, flight: 0.5 });
    expect(stepAt("VANISH", 1399).face).toBe(true);
  });

  it("then bursts for 1.1 s, the face model off", () => {
    expect(stepAt("VANISH", 1400)).toEqual({ ...off, jet: 1, flight: 1 });
    expect(stepAt("VANISH", 1950).burst).toBeCloseTo(0.5, 9);
    expect(stepAt("VANISH", 2500)).toEqual({ ...off, jet: 1, flight: 1, burst: 1 });
  });

  it("draws nothing more in VANISHED", () => {
    expect(stepAt("VANISHED", 100)).toEqual({ ...off, jet: 1, flight: 1, burst: 1 });
  });

  it("clears the smoke in 1.5 s, with puffs for the first 700 ms", () => {
    expect(stepAt("REAPPEAR", 0)).toEqual({ ...off, jet: 1, flight: 1, burst: 1, smoke: 1, puffMs: 0 });
    expect(stepAt("REAPPEAR", 750).smoke).toBe(0.5);
    expect(stepAt("REAPPEAR", 1500).smoke).toBe(0);
    expect(stepAt("REAPPEAR", 699).puffMs).toBe(699);
    expect(stepAt("REAPPEAR", 700).puffMs).toBeNull();
  });
});

describe("autoEndMs", () => {
  it("ends the fireball as soon as it has burst and leaves the other jutsus to the gesture", () => {
    expect(autoEndMs("fireball")).toBe(0);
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

// A face on a 1000x1000 frame: cheeks 234 / 454 across, forehead 10 and chin 152 down; z per point.
const mesh = (z: { 234?: number; 454?: number; 10?: number; 152?: number } = {}, n = 478) => {
  const points = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0 }));
  points[234] = { x: 0.4, y: 0.5, z: z[234] ?? 0 };
  points[454] = { x: 0.6, y: 0.5, z: z[454] ?? 0 };
  points[10] = { x: 0.5, y: 0.35, z: z[10] ?? 0 };
  points[152] = { x: 0.5, y: 0.65, z: z[152] ?? 0 };
  return points;
};

describe("headAim", () => {
  it("has no side to it for a face straight at the camera", () => {
    const a = headAim(mesh(), 1000, 1000)!;
    expect(a.turn).toBeCloseTo(0, 6);
    expect(Math.abs(a.x)).toBeCloseTo(0, 6);
    expect(Math.abs(a.y)).toBeCloseTo(0, 6);
  });

  it("points to the image left when the face's left cheek (454) comes forward", () => {
    const a = headAim(mesh({ 234: 0.1, 454: -0.1 }), 1000, 1000)!;
    expect(a.x).toBeCloseTo(-1, 6);
    expect(a.y).toBeCloseTo(0, 6);
    expect(a.turn).toBeCloseTo(Math.SQRT1_2, 4);
  });

  it("points up when the chin comes forward", () => {
    const a = headAim(mesh({ 10: 0.1, 152: -0.1 }), 1000, 1000)!;
    expect(a.x).toBeCloseTo(0, 6);
    expect(a.y).toBeCloseTo(-1, 6);
    expect(a.turn).toBeCloseTo(0.5547, 4);
  });

  it("is null without a full mesh", () => {
    expect(headAim(null, 1000, 1000)).toBeNull();
    expect(headAim(mesh({}, 477), 1000, 1000)).toBeNull();
  });
});

describe("castMode", () => {
  it("casts sideways from a yaw of 0.35, at the camera below it or with no face", () => {
    expect(castMode(null)).toBe("camera");
    expect(castMode({ x: 1, y: 0, turn: 0.34 })).toBe("camera");
    expect(castMode({ x: 1, y: 0, turn: 0.35 })).toBe("side");
    expect(castMode({ x: -1, y: 0, turn: 0.9 })).toBe("side");
  });

  it("never casts sideways from pitch alone", () => {
    expect(castMode({ x: 0, y: -1, turn: 0.9 })).toBe("camera");
    expect(castMode({ x: 0.5, y: -0.866, turn: 0.6 })).toBe("camera");
    expect(castMode({ x: 0.6, y: -0.8, turn: 0.6 })).toBe("side");
  });
});

describe("breathFire", () => {
  const mouth = { x: 500, y: 300, r: 40 };
  const left = { x: -1, y: 0 };
  const reach = 0.2 * Math.hypot(1000, 600);

  it("starts at the mouth with a small ball", () => {
    const f = breathFire(mouth, left, 1000, 600, 0);
    expect(f.tip).toEqual({ x: 500, y: 300 });
    expect(f.ball).toEqual({ x: 500, y: 300, r: 20 });
  });

  it("shoots out fast and swells late", () => {
    const f = breathFire(mouth, left, 1000, 600, 0.5);
    expect(f.tip.x).toBeCloseTo(500 - 0.75 * reach, 6);
    expect(f.tip.y).toBeCloseTo(300, 6);
    expect(f.ball.r).toBeCloseTo(20 + (72 - 20) * 0.25, 6);
  });

  it("ends 0.2 of the diagonal away, the ball 0.12 of the frame height", () => {
    const f = breathFire(mouth, left, 1000, 600, 1);
    expect(f.tip.x).toBeCloseTo(500 - reach, 6);
    expect(f.tip.y).toBeCloseTo(300, 6);
    expect(f.ball.x).toBe(f.tip.x);
    expect(f.ball.y).toBe(f.tip.y);
    expect(f.ball.r).toBeCloseTo(72, 6);
  });

  it("keeps the tip inside the frame", () => {
    const f = breathFire({ x: 500, y: 100, r: 40 }, { x: 0, y: -1 }, 1000, 600, 1);
    expect(f.tip).toEqual({ x: 500, y: 0 });
    expect(f.ball.x).toBe(500);
    expect(f.ball.y).toBe(0);
    expect(f.ball.r).toBeCloseTo(72, 6);
  });
});

describe("edgePoint", () => {
  it("follows the ray to the frame edge it reaches first", () => {
    expect(edgePoint({ x: 300, y: 300 }, { x: -1, y: 0 }, 1000, 600)).toEqual({ x: 0, y: 300 });
    expect(edgePoint({ x: 300, y: 300 }, { x: 0, y: 1 }, 1000, 600)).toEqual({ x: 300, y: 600 });
    const p = edgePoint({ x: 500, y: 300 }, { x: Math.SQRT1_2, y: -Math.SQRT1_2 }, 1000, 600);
    expect(p.x).toBeCloseTo(800, 6);
    expect(p.y).toBeCloseTo(0, 6);
  });

  it("stays put with no direction", () => {
    expect(edgePoint({ x: 300, y: 300 }, { x: 0, y: 0 }, 1000, 600)).toEqual({ x: 300, y: 300 });
  });
});

describe("detachedBall", () => {
  const start = { x: 400, y: 300, r: 60 };
  const end = { x: 0, y: 300 };

  it("leaves from the jet tip and speeds up to the edge, growing to 0.2 of the height", () => {
    expect(detachedBall(start, end, 600, 0)).toEqual(start);
    expect(detachedBall(start, end, 600, 0.5)).toEqual({ x: 300, y: 300, r: 90 });
    expect(detachedBall(start, end, 600, 1)).toEqual({ x: 0, y: 300, r: 120 });
  });
});

describe("burstFrame", () => {
  const ball = { x: 0, y: 300, r: 120 };

  it("triples in size as it fades out", () => {
    expect(burstFrame(ball, 0)).toEqual({ x: 0, y: 300, r: 120, alpha: 1 });
    expect(burstFrame(ball, 0.5)).toEqual({ x: 0, y: 300, r: 240, alpha: 0.5 });
    expect(burstFrame(ball, 1)).toEqual({ x: 0, y: 300, r: 360, alpha: 0 });
  });
});
