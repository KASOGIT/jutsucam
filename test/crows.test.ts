import { describe, expect, it } from "vitest";
import { canSpawnCrows, CROW_COUNT, crowFrame, crowTrail, sampleMaskPoints, spawnCrows, type Crow } from "../src/core/crows";
import { frontPassS } from "../src/core/dissolve";

// Returns the given values in order, then repeats the last one.
const seq = (...values: number[]) => {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
};

const crow = (over: Partial<Crow> = {}): Crow => ({
  x0: 100, y0: 200, dx: 1, dy: 0, speed: 600, delay: 0, size: 30, phase: 0, rise: 320, tier: "swarm", turn: 0, flaps: 3, ...over,
});
const hero = (over: Partial<Crow> = {}) => crow({ tier: "hero", size: 200, ...over });
const centre = (n: number) => Array.from({ length: n }, () => ({ x: 0.5, y: 0.5 }));

describe("sampleMaskPoints", () => {
  it("returns no point when no pixel reaches 0.5", () => {
    expect(sampleMaskPoints(new Float32Array([0, 0.49, 0.2, 0]), 2, 2, 10, seq(0.5))).toEqual([]);
  });

  it("returns no point for an empty mask or a count of 0", () => {
    expect(sampleMaskPoints(new Float32Array(0), 0, 0, 10, seq(0.5))).toEqual([]);
    expect(sampleMaskPoints(new Float32Array([1, 1, 1, 1]), 2, 2, 0, seq(0.5))).toEqual([]);
  });

  it("returns pixel centers in normalized coordinates, picked among pixels at 0.5 or more", () => {
    // 4x2 mask: person pixels at (1,0) with 0.5 and (2,1) with 1.
    const mask = new Float32Array([0, 0.5, 0, 0, 0, 0, 1, 0]);
    expect(sampleMaskPoints(mask, 4, 2, 3, seq(0, 0.99, 0.5))).toEqual([
      { x: 0.375, y: 0.25 },
      { x: 0.625, y: 0.75 },
      { x: 0.625, y: 0.75 },
    ]);
  });
});

describe("spawnCrows", () => {
  it("spawns 600 crows", () => {
    expect(CROW_COUNT).toBe(600);
  });

  it("returns no crow without points", () => {
    expect(spawnCrows([], 1280, 720, seq(0.5))).toEqual([]);
  });

  it("starts each crow on its point in pixels", () => {
    const [a, b] = spawnCrows([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }], 1280, 720, seq(0));
    expect([a.x0, a.y0, b.x0, b.y0]).toEqual([320, 360, 960, 360]);
  });

  it("aims away from the centroid with an upward bias of 0.5, as a unit vector in pixels", () => {
    // Centroid at (640, 360): left crow points left, right crow points right, both tilted up.
    const [a, b] = spawnCrows([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }], 1280, 720, seq(0));
    const n = Math.hypot(1, 0.5);
    expect(a.dx).toBeCloseTo(-1 / n);
    expect(a.dy).toBeCloseTo(-0.5 / n);
    expect(b.dx).toBeCloseTo(1 / n);
    expect(b.dy).toBeCloseTo(-0.5 / n);
  });

  it("measures the direction in pixels, not in normalized units, on a 16:9 frame", () => {
    // Offsets of 0.25 normalized on both axes are 320 px across and 180 px down.
    const [, b] = spawnCrows([{ x: 0.25, y: 0.25 }, { x: 0.75, y: 0.75 }], 1280, 720, seq(0));
    const ux = 320 / Math.hypot(320, 180);
    const uy = 180 / Math.hypot(320, 180) - 0.5;
    expect(b.dx).toBeCloseTo(ux / Math.hypot(ux, uy));
    expect(b.dy).toBeCloseTo(uy / Math.hypot(ux, uy));
  });

  it("flies a crow on the centroid straight up", () => {
    const [c] = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(0));
    expect(c.dx).toBeCloseTo(0);
    expect(c.dy).toBeCloseTo(-1);
  });

  it("draws speed, delay, size, phase, turn and flap rate from the random source, in that order, within their ranges", () => {
    const low = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(0))[0];
    [0.6 * 1280, 0, 48, 0, -0.8, 2.5].forEach((v, i) => expect([low.speed, low.delay, low.size, low.phase, low.turn, low.flaps][i]).toBeCloseTo(v));
    const mixed = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(1, 0.5, 0, 0.25, 0.75, 1))[0];
    [1.4 * 1280, 0.2, 48, 0.25, 0.4, 3.5].forEach((v, i) => expect([mixed.speed, mixed.delay, mixed.size, mixed.phase, mixed.turn, mixed.flaps][i]).toBeCloseTo(v));
  });

  it("takes each crow's delay from the given delays, in point order", () => {
    const [a, b] = spawnCrows([{ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }], 1280, 720, seq(0.5), [0, 0.57]);
    expect([a.delay, b.delay]).toEqual([0, 0.57]);
  });

  it("still draws speed, size, phase, turn and flap rate from the random source when delays are given", () => {
    const [c] = spawnCrows([{ x: 0.5, y: 0.5 }], 1280, 720, seq(1, 0, 0.25, 0.5, 0), [0.3]);
    [1.4 * 1280, 48, 0.25, 0, 2.5, 0.3].forEach((v, i) => expect([c.speed, c.size, c.phase, c.turn, c.flaps, c.delay][i]).toBeCloseTo(v));
  });

  it("scales the size to the frame height (swarm 48 to 88 px at 720p) and the rise to the width", () => {
    const c = spawnCrows([{ x: 0.5, y: 0.5 }], 640, 360, seq(1))[0];
    expect(c.size).toBeCloseTo(44);
    expect(c.rise).toBeCloseTo(0.25 * 640);
  });

  it("splits 600 crows by index: 480 swarm, 100 mid, 20 heroes last", () => {
    const crows = spawnCrows(centre(600), 1280, 720, seq(0));
    expect(crows).toHaveLength(600);
    expect([crows[0].tier, crows[479].tier, crows[480].tier, crows[579].tier, crows[580].tier, crows[599].tier]).toEqual([
      "swarm", "swarm", "mid", "mid", "hero", "hero",
    ]);
  });

  it("sizes each tier at 720p: swarm 48 to 88, mid 88 to 150, heroes 160 to 240", () => {
    const low = spawnCrows(centre(600), 1280, 720, seq(0));
    expect([low[0].size, low[480].size, low[580].size]).toEqual([48, 88, 160]);
    const high = spawnCrows(centre(600), 1280, 720, seq(1));
    expect([high[0].size, high[480].size, high[580].size]).toEqual([88, 150, 240]);
  });

  it("halves every tier's size at 360p", () => {
    const high = spawnCrows(centre(600), 640, 360, seq(1));
    expect([high[0].size, high[480].size, high[580].size]).toEqual([44, 75, 120]);
  });

  it("flies heroes slower, 0.3 to 0.6 widths per flight", () => {
    expect(spawnCrows(centre(600), 1280, 720, seq(0))[580].speed).toBeCloseTo(0.3 * 1280);
    expect(spawnCrows(centre(600), 1280, 720, seq(1))[580].speed).toBeCloseTo(0.6 * 1280);
    expect(spawnCrows(centre(600), 1280, 720, seq(1))[480].speed).toBeCloseTo(1.4 * 1280);
  });
});

describe("crowFrame", () => {
  it("hides the crow before its delay and once its 0.4 flight span is over", () => {
    expect(crowFrame(crow({ delay: 0.2 }), 0.2, false)).toBeNull();
    expect(crowFrame(crow({ delay: 0.2 }), 0.1, false)).toBeNull();
    expect(crowFrame(crow({ delay: 0.2 }), 0.601, false)).toBeNull();
    expect(crowFrame(crow({ delay: 0.2 }), 0.59, false)).not.toBeNull();
  });

  it("takes off at half speed and ends at 1.5x: 37.5% of the distance at mid flight, rising by rise * local^2", () => {
    // s 0.2 with delay 0: local 0.5. Speed 0.5 + local integrates to 0.5 * 0.5 + 0.5 * 0.25 = 0.375.
    const f = crowFrame(crow(), 0.2, false)!;
    expect(f.x).toBeCloseTo(100 + 600 * 0.375);
    expect(f.y).toBeCloseTo(200 - 320 * 0.25);
    // local 0.25: 0.125 + 0.03125.
    expect(crowFrame(crow(), 0.1, false)!.x).toBeCloseTo(100 + 600 * 0.15625);
  });

  it("keeps a straight line along its direction when it does not turn", () => {
    const f = crowFrame(crow({ dx: 0.6, dy: 0.8, rise: 0 }), 0.2, false)!;
    expect(f.x).toBeCloseTo(100 + 0.6 * 225);
    expect(f.y).toBeCloseTo(200 + 0.8 * 225);
  });

  it("curves along a circle of radius speed / turn, tangent to its direction at the start", () => {
    // Heading right with turn 0.8 (y down): the centre sits below the start, 750 px away.
    const c = crow({ turn: 0.8, rise: 0 });
    for (const s of [0.12, 0.24, 0.36]) {
      const f = crowFrame(c, s, false)!;
      expect(Math.hypot(f.x - 100, f.y - 950)).toBeCloseTo(750);
    }
    // Turn -0.8 curves the other way, centre above.
    const f = crowFrame(crow({ turn: -0.8, rise: 0 }), 0.24, false)!;
    expect(Math.hypot(f.x - 100, f.y + 550)).toBeCloseTo(750);
  });

  it("turns its heading with the arc: by turn * distance covered", () => {
    // local 0.5: 0.375 of the distance covered, heading 0.8 * 0.375 = 0.3.
    expect(crowFrame(crow({ turn: 0.8, rise: 0 }), 0.2, false)!.heading).toBeCloseTo(0.3);
  });

  it("fades in over the first 15% of its flight and out over the last 30%", () => {
    expect(crowFrame(crow(), 0.4 * 0.075, false)!.alpha).toBeCloseTo(0.5);
    expect(crowFrame(crow(), 0.4 * 0.5, false)!.alpha).toBe(1);
    expect(crowFrame(crow(), 0.4 * 0.85, false)!.alpha).toBeCloseTo(0.5);
  });

  it("grows a swarm or mid crow from 0.6x to 1.2x its size over the flight", () => {
    expect(crowFrame(crow({ size: 60 }), 0.2, false)!.size).toBeCloseTo(54);
    expect(crowFrame(crow({ size: 60, tier: "mid" }), 0.2, false)!.size).toBeCloseTo(54);
  });

  it("grows a hero from 0.5x to 1.8x, as it flies at the camera", () => {
    expect(crowFrame(hero(), 0.2, false)!.size).toBeCloseTo(230);
    expect(crowFrame(hero({ size: 240 }), 0.4 * 0.999, false)!.size).toBeCloseTo(240 * (0.5 + 1.3 * 0.999));
  });

  it("faces its velocity: forward plus the climb", () => {
    // At local 0.5 the speed factor is 1: velocity (600, -320) per flight.
    expect(crowFrame(crow(), 0.2, false)!.heading).toBeCloseTo(Math.atan2(-320, 600));
  });

  it("turns around when the flight plays backward, so crows fly head first", () => {
    expect(crowFrame(crow(), 0.2, true)!.heading).toBeCloseTo(Math.atan2(-320, 600) + Math.PI);
    const forward = crowFrame(crow(), 0.3, false)!;
    const backward = crowFrame(crow(), 0.3, true)!;
    expect([backward.x, backward.y, backward.alpha, backward.size]).toEqual([forward.x, forward.y, forward.alpha, forward.size]);
  });

  it("cycles 8 top-view flap frames at its flap rate, offset by the phase", () => {
    // local 0.5 at 3 flaps per flight: 1.5 flaps, frame 4.
    expect(crowFrame(crow(), 0.2, false)!.frame).toBe(4);
    expect(crowFrame(crow({ phase: 0.125 }), 0.2, false)!.frame).toBe(5);
    // 2.5 flaps per flight: 1.25 flaps, frame 2.
    expect(crowFrame(crow({ flaps: 2.5 }), 0.2, false)!.frame).toBe(2);
  });

  it("draws a hero in the 4 front-view frames 8 to 11, then glides on frame 9 from local 0.7", () => {
    // local 0.5 at 3 flaps: 1.5 flaps over 4 frames, frame 8 + 2.
    expect(crowFrame(hero(), 0.2, false)!.frame).toBe(10);
    expect(crowFrame(hero({ phase: 0.25 }), 0.2, false)!.frame).toBe(11);
    expect(crowFrame(hero(), 0.4 * 0.8, false)!.frame).toBe(9);
    expect(crowFrame(hero({ phase: 0.5 }), 0.4 * 0.95, false)!.frame).toBe(9);
  });

  it("keeps a hero upright at heading 0, facing the camera or, played backward, showing its back", () => {
    expect(crowFrame(hero({ turn: 0.5 }), 0.2, false)!.heading).toBe(0);
    expect(crowFrame(hero({ turn: 0.5 }), 0.2, true)!.heading).toBe(0);
  });

  it("draws a hero played backward in the 4 back-view frames 15 to 18, gliding on 16 from local 0.7", () => {
    expect(crowFrame(hero(), 0.2, true)!.frame).toBe(17);
    expect(crowFrame(hero({ phase: 0.25 }), 0.2, true)!.frame).toBe(18);
    expect(crowFrame(hero(), 0.4 * 0.8, true)!.frame).toBe(16);
    expect(crowFrame(hero(), 0.2, false)!.frame).toBe(10);
  });

  it("banks into its turn: roll 0.75 * turn, at most 0.6 rad, mirrored when the flight plays backward", () => {
    expect(crowFrame(crow(), 0.2, false)!.roll).toBe(0);
    expect(crowFrame(crow({ turn: 0.8 }), 0.2, false)!.roll).toBeCloseTo(0.6);
    expect(crowFrame(crow({ turn: -0.4 }), 0.2, false)!.roll).toBeCloseTo(-0.3);
    expect(crowFrame(crow({ turn: 0.8 }), 0.2, true)!.roll).toBeCloseTo(-0.6);
  });

  it("does not bank a hero: the bank is drawn for the top view, and a hero faces the camera", () => {
    expect(crowFrame(hero({ turn: 0.8 }), 0.2, false)!.roll).toBe(0);
    expect(crowFrame(hero({ turn: 0.8 }), 0.2, true)!.roll).toBe(0);
  });
});

describe("crows born on the dissolve front", () => {
  it("leaves no crow in the air at the end of the phase, even the last one born", () => {
    const last = crow({ delay: frontPassS(1) });
    expect(crowFrame(last, 0.999, false)).toBeNull();
    expect(crowFrame(last, frontPassS(1) + 0.01, false)).not.toBeNull();
  });
});

describe("canSpawnCrows", () => {
  it("spawns in VANISH only in the first 10% of the flight", () => {
    expect(canSpawnCrows(0, false)).toBe(true);
    expect(canSpawnCrows(0.1, false)).toBe(true);
    expect(canSpawnCrows(0.11, false)).toBe(false);
  });

  it("spawns in REAPPEAR only in the first 10% of the backward flight", () => {
    expect(canSpawnCrows(1, true)).toBe(true);
    expect(canSpawnCrows(0.9, true)).toBe(true);
    expect(canSpawnCrows(0.89, true)).toBe(false);
  });
});

describe("crowTrail", () => {
  it("draws two fading copies behind the crow, then the crow, at 0.004 flight steps", () => {
    const c = crow();
    const trail = crowTrail(c, 0.3, false);
    expect(trail).toHaveLength(3);
    const at = (s: number) => crowFrame(c, s, false)!;
    expect(trail[0]).toEqual({ ...at(0.3 - 0.008), alpha: at(0.3 - 0.008).alpha * 0.25 });
    expect(trail[1]).toEqual({ ...at(0.3 - 0.004), alpha: at(0.3 - 0.004).alpha * 0.5 });
    expect(trail[2]).toEqual(at(0.3));
  });

  it("puts the copies at a later flight time when the flight plays backward, where the crow just was", () => {
    const c = crow();
    const trail = crowTrail(c, 0.3, true);
    expect(trail[0].x).toBeCloseTo(crowFrame(c, 0.308, true)!.x);
    expect(trail[1].x).toBeCloseTo(crowFrame(c, 0.304, true)!.x);
    expect(trail[2]).toEqual(crowFrame(c, 0.3, true));
  });

  it("drops copies outside the flight and returns nothing for a hidden crow", () => {
    // delay 0: s 0.006 and its first copy at 0.002 are in flight, the second copy at -0.002 is not.
    expect(crowTrail(crow(), 0.006, false)).toHaveLength(2);
    // s 0.401: the crow has landed but both copies (0.393, 0.397) are still in flight.
    expect(crowTrail(crow(), 0.401, false)).toEqual([]);
    // Backward, just before the delay: the crow is hidden, its copies at 0.203 and 0.207 are not.
    expect(crowTrail(crow({ delay: 0.2 }), 0.199, true)).toEqual([]);
  });

  it("draws a hero alone, without copies", () => {
    expect(crowTrail(hero(), 0.3, false)).toEqual([crowFrame(hero(), 0.3, false)]);
  });
});
