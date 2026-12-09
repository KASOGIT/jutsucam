import { describe, expect, it } from "vitest";
import { convexHull, createDustCubeController, CUBE_EDGES, cubeTarget, cubeVertices, dustAlpha, dustTimes, moteFrame, pathMask, sparkleFrame, spawnMotes, throwAnchor } from "../src/core/dustCube";
import { autoEndMs } from "../src/core/fireball";

// Timeline from the plan: charge 1000; VANISH throw 0-600, boom 600-900, flash 600-800, dust 900-2300;
// REAPPEAR fades the void by 1200.
describe("createDustCubeController", () => {
  const at = (path: [string, number][]) => {
    const c = createDustCubeController();
    let step = c.update("IDLE", 0);
    for (const [state, t] of path) step = c.update(state as never, t);
    return step;
  };
  const vanish = (e: number) => at([["VANISH", 0], ["VANISH", e]]);

  it("is off and runs no model when idle", () => {
    expect(at([])).toEqual({ hands: false, cube: 0, throw: 0, boom: 0, flash: 0, dust: 0, void: 0 });
  });

  it("grows the cube between the hands over the 1 s charge", () => {
    expect(at([["CHARGING", 0]]).cube).toBe(0);
    const mid = at([["CHARGING", 0], ["CHARGING", 500]]);
    expect(mid).toEqual({ hands: true, cube: 0.5, throw: 0, boom: 0, flash: 0, dust: 0, void: 0 });
    expect(at([["CHARGING", 0], ["CHARGING", 1000]]).cube).toBe(1);
  });

  it("throws the cube over the first 600 ms of VANISH, without the hands", () => {
    expect(vanish(0).throw).toBe(0);
    expect(vanish(300).throw).toBeCloseTo(0.5, 6);
    expect(vanish(600).throw).toBe(1);
    expect(vanish(300).hands).toBe(false);
    expect(vanish(300).cube).toBe(1);
    expect(vanish(300).void).toBe(1);
  });

  it("booms from 600 to 900 ms with a flash fading from 600 to 800 ms", () => {
    expect(vanish(599).boom).toBe(0);
    expect(vanish(750).boom).toBeCloseTo(0.5, 6);
    expect(vanish(900).boom).toBe(1);
    expect(vanish(599).flash).toBe(0);
    expect(vanish(600).flash).toBe(1);
    expect(vanish(700).flash).toBeCloseTo(0.5, 6);
    expect(vanish(800).flash).toBe(0);
  });

  it("turns to dust from 900 to 2300 ms while the edges fade", () => {
    expect(vanish(900).dust).toBe(0);
    expect(vanish(1600).dust).toBeCloseTo(0.5, 6);
    expect(vanish(1600).cube).toBeCloseTo(0.5, 6);
    expect(vanish(2300).dust).toBe(1);
    expect(vanish(2300).cube).toBe(0);
  });

  it("holds the void through VANISHED", () => {
    expect(at([["VANISHED", 0], ["VANISHED", 500]])).toEqual({ hands: false, cube: 0, throw: 1, boom: 1, flash: 0, dust: 1, void: 1 });
  });

  it("fades the void by 1200 ms of REAPPEAR", () => {
    expect(at([["REAPPEAR", 0], ["REAPPEAR", 600]]).void).toBeCloseTo(0.5, 6);
    expect(at([["REAPPEAR", 0], ["REAPPEAR", 1200]])).toEqual({ hands: false, cube: 0, throw: 1, boom: 1, flash: 0, dust: 1, void: 0 });
  });
});

describe("autoEndMs", () => {
  it("ends the dust cube 800 ms into VANISHED", () => {
    expect(autoEndMs("dustCube")).toBe(800);
    expect(autoEndMs("fireball")).toBe(0);
    expect(autoEndMs("hologram")).toBeNull();
  });
});

describe("cubeTarget", () => {
  it("centres the cube on the person above the hands, enclosing head and torso", () => {
    const t = cubeTarget({ x: 400, y: 450, r: 30 }, 800, 600);
    expect(t.x).toBeCloseTo(400, 6);
    expect(t.y).toBeCloseTo(360, 6);
    expect(t.r).toBeCloseTo(252, 6);
  });

  it("keeps the centre inside the middle of the frame", () => {
    const low = cubeTarget({ x: 10, y: 600, r: 30 }, 800, 600);
    expect(low.x).toBeCloseTo(240, 6);
    expect(low.y).toBeCloseTo(390, 6);
    const high = cubeTarget({ x: 790, y: 0, r: 30 }, 800, 600);
    expect(high.x).toBeCloseTo(560, 6);
    expect(high.y).toBeCloseTo(210, 6);
  });
});

describe("throwAnchor", () => {
  const from = { x: 100, y: 500, r: 20 };
  const to = { x: 500, y: 100, r: 220 };
  it("starts at the hands, ends at the target, and eases out", () => {
    expect(throwAnchor(from, to, 0)).toEqual(from);
    expect(throwAnchor(from, to, 1)).toEqual(to);
    const mid = throwAnchor(from, to, 0.5);
    expect(mid.x).toBeCloseTo(450, 6);
    expect(mid.y).toBeCloseTo(150, 6);
    expect(mid.r).toBeCloseTo(195, 6);
  });
});

describe("cubeVertices", () => {
  const c = { x: 400, y: 300, r: 50 };
  it("gives 8 vertices joined by 12 edges, 3 at each vertex", () => {
    expect(cubeVertices(c, 0)).toHaveLength(8);
    expect(CUBE_EDGES).toHaveLength(12);
    const degree = new Array(8).fill(0);
    for (const [a, b] of CUBE_EDGES) {
      expect(a).not.toBe(b);
      degree[a]++;
      degree[b]++;
    }
    expect(degree).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);
  });

  it("is centred on the anchor, within a half diagonal, and turns with the spin", () => {
    for (const spin of [0, 0.7, 2]) {
      const v = cubeVertices(c, spin);
      expect(v.reduce((s, p) => s + p.x, 0) / 8).toBeCloseTo(400, 6);
      expect(v.reduce((s, p) => s + p.y, 0) / 8).toBeCloseTo(300, 6);
      for (const p of v) expect(Math.hypot(p.x - 400, p.y - 300)).toBeLessThanOrEqual(50 * Math.sqrt(3) + 1e-6);
    }
    expect(cubeVertices(c, 0.7)).not.toEqual(cubeVertices(c, 0));
  });

  it("keeps every edge at most a side long, and the body diagonal longer than any edge", () => {
    for (const spin of [0, 0.7, 2]) {
      const v = cubeVertices(c, spin);
      const length = (a: number, b: number) => Math.hypot(v[a].x - v[b].x, v[a].y - v[b].y);
      const longest = Math.max(...CUBE_EDGES.map(([a, b]) => length(a, b)));
      expect(longest).toBeLessThanOrEqual(100 + 1e-6);
      expect(length(0, 6)).toBeGreaterThan(longest);
    }
  });

  it("is a solid outline: its hull covers the centre", () => {
    const mask = pathMask(convexHull(cubeVertices({ x: 5, y: 5, r: 3 }, 0.4)), 10, 10);
    expect(mask[5 * 10 + 5]).toBe(1);
    expect(mask[0]).toBe(0);
  });
});

describe("sparkleFrame", () => {
  it("is deterministic and stays in range", () => {
    expect(sparkleFrame(3, 1234)).toEqual(sparkleFrame(3, 1234));
    expect(sparkleFrame(3, 1234)).not.toEqual(sparkleFrame(4, 1234));
    expect(sparkleFrame(3, 0).angle).not.toBe(sparkleFrame(3, 500).angle);
    for (let i = 0; i < 24; i++) for (const t of [0, 250, 999, 5000]) {
      const f = sparkleFrame(i, t);
      expect(f.radius).toBeGreaterThanOrEqual(1.2);
      expect(f.radius).toBeLessThanOrEqual(1.9);
      expect(f.alpha).toBeGreaterThanOrEqual(0);
      expect(f.alpha).toBeLessThanOrEqual(1);
      expect(Number.isFinite(f.angle)).toBe(true);
    }
  });
});

describe("convexHull", () => {
  it("drops points inside", () => {
    const hull = convexHull([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 2, y: 2 }, { x: 4, y: 4 }, { x: 0, y: 4 }, { x: 4, y: 0 }]);
    expect(hull).toHaveLength(4);
    expect(hull).toEqual(expect.arrayContaining([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }]));
  });

  it("is empty for no points", () => {
    expect(convexHull([])).toEqual([]);
  });

  it("drops a point on an edge", () => {
    expect(convexHull([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }])).toHaveLength(4);
  });
});

const W = 10;
const H = 10;
const square = [{ x: 2, y: 2 }, { x: 6, y: 2 }, { x: 6, y: 6 }, { x: 2, y: 6 }];
const at = (a: ArrayLike<number>, x: number, y: number) => a[y * W + x];

describe("pathMask", () => {
  it("is 1 for pixels whose centre is inside the hull and 0 outside", () => {
    const mask = pathMask(square, W, H);
    expect(at(mask, 4, 4)).toBe(1);
    expect(at(mask, 2, 2)).toBe(1);
    expect(at(mask, 5, 5)).toBe(1);
    expect(at(mask, 6, 4)).toBe(0);
    expect(at(mask, 0, 0)).toBe(0);
    expect(at(mask, 4, 1)).toBe(0);
  });

  it("is empty with fewer than 3 hull points", () => {
    expect(Array.from(pathMask(square.slice(0, 2), W, H)).every((v) => v === 0)).toBe(true);
  });

  it("reuses the output buffer when it fits", () => {
    const out = new Float32Array(W * H);
    expect(pathMask(square, W, H, out)).toBe(out);
  });
});

describe("dustTimes and dustAlpha", () => {
  const mask = pathMask(square, W, H);
  const centre = { x: 4, y: 4 };

  it("turns to dust from the middle outward, never outside the cube", () => {
    const times = dustTimes(mask, W, H, centre, 0);
    expect(at(times, 3, 3)).toBeLessThan(at(times, 4, 2));
    expect(at(times, 3, 3)).toBeLessThan(at(times, 2, 2));
    expect(at(times, 0, 0)).toBe(Infinity);
  });

  it("keeps every time inside the cube between 0 and 1, with noise, the farthest pixel at 1", () => {
    for (const noise of [0, 0.3]) {
      const times = dustTimes(mask, W, H, centre, noise);
      for (let i = 0; i < times.length; i++) if (mask[i]) {
        expect(times[i]).toBeGreaterThanOrEqual(0);
        expect(times[i]).toBeLessThanOrEqual(1);
      }
    }
    expect(Math.max(...Array.from(dustTimes(mask, W, H, centre, 0)).filter(Number.isFinite))).toBeCloseTo(1, 6);
  });

  it("shows nothing at the start and the whole cube at the end", () => {
    const times = dustTimes(mask, W, H, centre, 0.3);
    expect(Array.from(dustAlpha(times, 0)).every((v) => v === 0)).toBe(true);
    const full = dustAlpha(times, 1);
    for (let i = 0; i < full.length; i++) expect(full[i]).toBe(mask[i] ? 255 : 0);
  });

  it("covers the middle before the corners", () => {
    const half = dustAlpha(dustTimes(mask, W, H, centre, 0), 0.5);
    expect(at(half, 3, 3)).toBe(255);
    expect(at(half, 2, 2)).toBe(0);
  });
});

describe("motes", () => {
  const times = dustTimes(pathMask(square, W, H), W, H, { x: 4, y: 4 }, 0);

  it("spawns the count asked, each on a pixel of the path, timed with the dust there", () => {
    let i = 0;
    const rand = () => ((i = (i * 7 + 3) % 11), i / 11);
    const motes = spawnMotes(times, W, H, 20, rand);
    expect(motes).toHaveLength(20);
    for (const m of motes) {
      const px = Math.floor(m.x * W);
      const py = Math.floor(m.y * H);
      expect(at(times, px, py)).toBeLessThanOrEqual(1);
      expect(m.at).toBeCloseTo(at(times, px, py), 6);
    }
  });

  it("spawns none without a path", () => {
    expect(spawnMotes(new Float32Array(W * H).fill(Infinity), W, H, 20, Math.random)).toEqual([]);
  });

  it("drifts and fades over its life, and is gone before it starts and after it ends", () => {
    const mote = { x: 0.5, y: 0.5, at: 0, vx: 0.1, vy: -0.2 };
    expect(moteFrame(mote, -1)).toBeNull();
    const a = moteFrame(mote, 0)!;
    const b = moteFrame(mote, 400)!;
    expect(a.alpha).toBe(1);
    expect(b.alpha).toBeLessThan(a.alpha);
    expect(b.alpha).toBeGreaterThan(0);
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.y).toBeLessThan(a.y);
    expect(moteFrame(mote, 900)).toBeNull();
  });
});

describe("pathMask winding", () => {
  it("fills the same cells for either winding and for the hull of the corners", () => {
    const cw = Array.from(pathMask(square, W, H));
    expect(Array.from(pathMask([...square].reverse(), W, H))).toEqual(cw);
    expect(Array.from(pathMask(convexHull([square[2], square[0], square[3], square[1]]), W, H))).toEqual(cw);
    expect(cw.filter((v) => v > 0)).toHaveLength(16);
  });
});
