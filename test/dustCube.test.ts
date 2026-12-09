import { describe, expect, it } from "vitest";
import { aimCorner, convexHull, cornerPoint, createDustCubeController, CUBE_EDGES, dustAlpha, dustTimes, moteFrame, pathMask, pointDirection, prismVertices, spawnMotes } from "../src/core/dustCube";
import { autoEndMs } from "../src/core/fireball";

// Timeline from the plan: charge 1000; VANISH aim 0-300, extend 300-900, flash 900-1100, dust 1100-2500;
// REAPPEAR fades the void by 1200.
describe("createDustCubeController", () => {
  const at = (path: [string, number][]) => {
    const c = createDustCubeController();
    let step = c.update("IDLE", 0);
    for (const [state, t] of path) step = c.update(state as never, t);
    return step;
  };

  it("is off and runs no model when idle", () => {
    expect(at([])).toEqual({ hands: false, segmenter: false, cube: 0, aim: false, extend: 0, flash: 0, dust: 0, void: 0 });
  });

  it("grows the cube between the hands over the 1 s charge", () => {
    expect(at([["CHARGING", 0]]).cube).toBe(0);
    const mid = at([["CHARGING", 0], ["CHARGING", 500]]);
    expect(mid.cube).toBeCloseTo(0.5, 6);
    expect(mid.hands).toBe(true);
    expect(mid.segmenter).toBe(true);
    expect(mid.extend).toBe(0);
    expect(at([["CHARGING", 0], ["CHARGING", 1000]]).cube).toBe(1);
  });

  it("aims for the first 300 ms of VANISH with the hands, then lets them go", () => {
    const aim = at([["VANISH", 0], ["VANISH", 299]]);
    expect(aim.aim).toBe(true);
    expect(aim.hands).toBe(true);
    expect(aim.extend).toBe(0);
    const after = at([["VANISH", 0], ["VANISH", 300]]);
    expect(after.aim).toBe(false);
    expect(after.hands).toBe(false);
  });

  it("extends from 300 to 900 ms, flashes from 900 to 1100 ms, then turns to dust until 2500 ms", () => {
    expect(at([["VANISH", 0], ["VANISH", 600]]).extend).toBeCloseTo(0.5, 6);
    expect(at([["VANISH", 0], ["VANISH", 900]]).extend).toBe(1);
    expect(at([["VANISH", 0], ["VANISH", 899]]).flash).toBe(0);
    expect(at([["VANISH", 0], ["VANISH", 900]]).flash).toBe(1);
    expect(at([["VANISH", 0], ["VANISH", 1000]]).flash).toBeCloseTo(0.5, 6);
    expect(at([["VANISH", 0], ["VANISH", 1100]]).flash).toBe(0);
    expect(at([["VANISH", 0], ["VANISH", 1100]]).dust).toBe(0);
    expect(at([["VANISH", 0], ["VANISH", 1800]]).dust).toBeCloseTo(0.5, 6);
    expect(at([["VANISH", 0], ["VANISH", 2500]]).dust).toBe(1);
    const v = at([["VANISH", 0], ["VANISH", 1800]]);
    expect(v.cube).toBe(1);
    expect(v.void).toBe(1);
    expect(v.segmenter).toBe(true);
  });

  it("holds the void through VANISHED", () => {
    expect(at([["VANISHED", 0], ["VANISHED", 500]])).toEqual({ hands: false, segmenter: true, cube: 1, aim: false, extend: 1, flash: 0, dust: 1, void: 1 });
  });

  it("fades the void and the prism by 1200 ms of REAPPEAR, then stops the segmenter", () => {
    const mid = at([["REAPPEAR", 0], ["REAPPEAR", 600]]);
    expect(mid.void).toBeCloseTo(0.5, 6);
    expect(mid.cube).toBeCloseTo(0.5, 6);
    expect(mid.segmenter).toBe(true);
    const done = at([["REAPPEAR", 0], ["REAPPEAR", 1200]]);
    expect(done.void).toBe(0);
    expect(done.cube).toBe(0);
    expect(done.segmenter).toBe(false);
  });
});

describe("autoEndMs", () => {
  it("ends the dust cube 800 ms into VANISHED", () => {
    expect(autoEndMs("dustCube")).toBe(800);
    expect(autoEndMs("fireball")).toBe(0);
    expect(autoEndMs("hologram")).toBeNull();
  });
});

// A hand: wrist (0) and middle knuckle (9) set, the rest at the wrist.
const hand = (wrist: [number, number], knuckle: [number, number]) => {
  const points = Array.from({ length: 21 }, () => ({ x: wrist[0], y: wrist[1] }));
  points[9] = { x: knuckle[0], y: knuckle[1] };
  return points;
};

describe("pointDirection", () => {
  it("is straight up when both hands point up", () => {
    const d = pointDirection([hand([0.4, 0.6], [0.4, 0.5]), hand([0.6, 0.6], [0.6, 0.5])], 800, 600)!;
    expect(d.x).toBeCloseTo(0, 6);
    expect(d.y).toBeCloseTo(-1, 6);
  });

  it("follows one hand, in pixels, as a unit vector", () => {
    const d = pointDirection([hand([0.5, 0.5], [0.6, 0.5])], 800, 600)!;
    expect(d.x).toBeCloseTo(1, 6);
    expect(d.y).toBeCloseTo(0, 6);
  });

  it("is null with opposed hands or none", () => {
    expect(pointDirection([hand([0.4, 0.5], [0.4, 0.4]), hand([0.6, 0.5], [0.6, 0.6])], 800, 600)).toBeNull();
    expect(pointDirection([], 800, 600)).toBeNull();
  });
});

describe("aimCorner", () => {
  const W = 800;
  const H = 600;
  it("places the corners on the frame", () => {
    expect(cornerPoint("topLeft", W, H)).toEqual({ x: 0, y: 0 });
    expect(cornerPoint("topRight", W, H)).toEqual({ x: W, y: 0 });
    expect(cornerPoint("bottomLeft", W, H)).toEqual({ x: 0, y: H });
    expect(cornerPoint("bottomRight", W, H)).toEqual({ x: W, y: H });
  });

  it("picks the corner the direction points at", () => {
    const from = { x: 400, y: 450 };
    const s = Math.SQRT1_2;
    expect(aimCorner(from, { x: -s, y: -s }, W, H, null)).toBe("topLeft");
    expect(aimCorner(from, { x: s, y: -s }, W, H, null)).toBe("topRight");
    expect(aimCorner({ x: 400, y: 300 }, { x: -s, y: s }, W, H, null)).toBe("bottomLeft");
    expect(aimCorner({ x: 400, y: 300 }, { x: s, y: s }, W, H, null)).toBe("bottomRight");
  });

  it("keeps the last corner unless another wins by more than 0.1", () => {
    // From the centre, the top corners differ in cosine by 1.6 sin(tilt) for a direction tilted right of up.
    const from = { x: 400, y: 300 };
    const tilted = (diff: number) => {
      const sin = diff / 1.6;
      return { x: sin, y: -Math.sqrt(1 - sin * sin) };
    };
    expect(aimCorner(from, tilted(0.05), W, H, "topLeft")).toBe("topLeft");
    expect(aimCorner(from, tilted(0.15), W, H, "topLeft")).toBe("topRight");
  });

  it("with no direction keeps the last corner, else takes the top corner farthest from the hands", () => {
    expect(aimCorner({ x: 200, y: 400 }, null, W, H, "bottomLeft")).toBe("bottomLeft");
    expect(aimCorner({ x: 200, y: 400 }, null, W, H, null)).toBe("topRight");
    expect(aimCorner({ x: 600, y: 400 }, null, W, H, null)).toBe("topLeft");
  });
});

describe("prismVertices", () => {
  const anchor = { x: 400, y: 400, r: 40 };
  const corner = { x: 800, y: 0 };

  it("gives 8 vertices joined by 12 edges, 3 at each vertex", () => {
    expect(prismVertices(anchor, corner, 0.5, 0)).toHaveLength(8);
    expect(CUBE_EDGES).toHaveLength(12);
    const degree = new Array(8).fill(0);
    for (const [a, b] of CUBE_EDGES) {
      expect(a).not.toBe(b);
      degree[a]++;
      degree[b]++;
    }
    expect(degree).toEqual([3, 3, 3, 3, 3, 3, 3, 3]);
  });

  const centre = (points: { x: number; y: number }[]) => ({ x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length });

  it("keeps the near face on the hands", () => {
    for (const u of [0, 0.5, 1]) {
      const near = centre(prismVertices(anchor, corner, u, 0.3).slice(0, 4));
      expect(near.x).toBeCloseTo(400, 6);
      expect(near.y).toBeCloseTo(400, 6);
    }
  });

  it("puts the far face at the hands at u 0 and centred on the corner at u 1", () => {
    const start = centre(prismVertices(anchor, corner, 0, 0).slice(4));
    expect(Math.hypot(start.x - 400, start.y - 400)).toBeLessThanOrEqual(anchor.r);
    const end = centre(prismVertices(anchor, corner, 1, 0).slice(4));
    expect(end.x).toBeCloseTo(800, 6);
    expect(end.y).toBeCloseTo(0, 6);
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
  const from = { x: 2, y: 4 };
  const to = { x: 6, y: 4 };

  it("turns to dust from the hands toward the corner, never outside the path", () => {
    const times = dustTimes(mask, W, H, from, to, 0);
    expect(at(times, 2, 4)).toBeLessThan(at(times, 4, 4));
    expect(at(times, 4, 4)).toBeLessThan(at(times, 5, 4));
    expect(at(times, 0, 0)).toBe(Infinity);
  });

  it("keeps every time inside the path between 0 and 1, with noise", () => {
    const times = dustTimes(mask, W, H, from, to, 0.3);
    for (let i = 0; i < times.length; i++) if (mask[i]) {
      expect(times[i]).toBeGreaterThanOrEqual(0);
      expect(times[i]).toBeLessThanOrEqual(1);
    }
  });

  it("shows nothing at the start and the whole path at the end", () => {
    const times = dustTimes(mask, W, H, from, to, 0.3);
    expect(Array.from(dustAlpha(times, 0)).every((v) => v === 0)).toBe(true);
    const full = dustAlpha(times, 1);
    for (let i = 0; i < full.length; i++) expect(full[i]).toBe(mask[i] ? 255 : 0);
  });

  it("covers the near half of the path before the far half", () => {
    const half = dustAlpha(dustTimes(mask, W, H, from, to, 0), 0.5);
    expect(at(half, 2, 4)).toBe(255);
    expect(at(half, 5, 4)).toBe(0);
  });
});

describe("motes", () => {
  const times = dustTimes(pathMask(square, W, H), W, H, { x: 2, y: 4 }, { x: 6, y: 4 }, 0);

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
