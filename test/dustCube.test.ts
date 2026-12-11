import { describe, expect, it } from "vitest";
import { convexHull, createDustCubeController, shardFrame, shatterShards, CUBE_EDGES, cubeTarget, cubeVertices, dustAlpha, dustBusy, dustTimes, DUST_MS, GLASS, MOTE_MS, moteColor, moteFrame, pathMask, SHARDS_PER_EDGE, sparkleFrame, spawnMotes, throwAnchor, voidBytes } from "../src/core/dustCube";
import { autoEndMs } from "../src/core/fireball";

// Timeline from the plan: charge 1000; VANISH throw 0-600, boom 600-900, flash 600-800, dust 900-2300;
// VANISHED fades the void into the room over 800 ms and holds; REAPPEAR reforms the cube by 500 and shatters it
// from 600 over 1000 ms.
describe("createDustCubeController", () => {
  const at = (path: [string, number][]) => {
    const c = createDustCubeController();
    let step = c.update("IDLE", 0);
    for (const [state, t] of path) step = c.update(state as never, t);
    return step;
  };
  const vanish = (e: number) => at([["VANISH", 0], ["VANISH", e]]);

  it("is off and runs no model when idle", () => {
    expect(at([])).toEqual({ hands: false, cube: 0, throw: 0, boom: 0, flash: 0, dust: 0, void: 0, room: 0, shatter: 0 });
  });

  it("grows the cube between the hands over the 1 s charge", () => {
    expect(at([["CHARGING", 0]]).cube).toBe(0);
    const mid = at([["CHARGING", 0], ["CHARGING", 500]]);
    expect(mid).toEqual({ hands: true, cube: 0.5, throw: 0, boom: 0, flash: 0, dust: 0, void: 0, room: 0, shatter: 0 });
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

  it("never flashes in VANISH once the boom is done, so the throw's flash cannot pass for the shatter's", () => {
    for (let e = 0; e <= 2500; e += 10) {
      const step = vanish(e);
      if (step.flash > 0) expect(step.boom).toBeLessThan(1);
    }
  });

  it("turns to dust from 900 to 2300 ms while the edges fade", () => {
    expect(vanish(900).dust).toBe(0);
    expect(vanish(1600).dust).toBeCloseTo(0.5, 6);
    expect(vanish(1600).cube).toBeCloseTo(0.5, 6);
    expect(vanish(2300).dust).toBe(1);
    expect(vanish(2300).cube).toBe(0);
  });

  it("fades the empty room in over the full void in 800 ms of VANISHED, so the person never shows, then holds it", () => {
    expect(at([["VANISHED", 0], ["VANISHED", 400]])).toEqual({ hands: false, cube: 0, throw: 1, boom: 1, flash: 0, dust: 1, void: 1, room: 0.5, shatter: 0 });
    expect(at([["VANISHED", 0], ["VANISHED", 799]]).void).toBe(1);
    expect(at([["VANISHED", 0], ["VANISHED", 800]])).toMatchObject({ void: 0, room: 1 });
    expect(at([["VANISHED", 0], ["VANISHED", 60000]])).toMatchObject({ void: 0, room: 1 });
  });

  it("reforms the cube over the room by 500 ms of REAPPEAR", () => {
    const reappear = (e: number) => at([["REAPPEAR", 0], ["REAPPEAR", e]]);
    expect(reappear(0)).toMatchObject({ cube: 0, room: 1, void: 0, shatter: 0, flash: 0 });
    expect(reappear(250).cube).toBeCloseTo(0.5, 6);
    expect(reappear(599)).toMatchObject({ cube: 1, room: 1, shatter: 0, flash: 0 });
  });

  it("shatters at 600 ms with a 150 ms flash, the live frame back, the pieces flying until 1600 ms", () => {
    const reappear = (e: number) => at([["REAPPEAR", 0], ["REAPPEAR", e]]);
    expect(reappear(600)).toMatchObject({ cube: 0, room: 0, shatter: 0, flash: 1 });
    expect(reappear(675).flash).toBeCloseTo(0.5, 6);
    expect(reappear(750).flash).toBe(0);
    expect(reappear(1100).shatter).toBeCloseTo(0.5, 6);
    expect(reappear(1600).shatter).toBe(1);
  });
});

describe("autoEndMs", () => {
  it("keeps the dust cube's person gone until the gesture is recast", () => {
    expect(autoEndMs("dustCube")).toBeNull();
    expect(autoEndMs("fireball")).toBe(0);
    expect(autoEndMs("hologram")).toBeNull();
  });
});

describe("cubeTarget", () => {
  it("centres the cube on the person above the hands, enclosing head and torso", () => {
    const t = cubeTarget({ x: 400, y: 450, r: 30 }, 800, 600);
    expect(t.x).toBeCloseTo(400, 6);
    expect(t.y).toBeCloseTo(360, 6);
    expect(t.r).toBeCloseTo(330, 6);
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
    const mote = { x: 0.5, y: 0.5, at: 0, vx: 0.1, vy: -0.2, size: 1 };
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

describe("shatter", () => {
  // A square hull of radius about 2.83 around (5, 5).
  const hull = [{ x: 3, y: 3 }, { x: 7, y: 3 }, { x: 7, y: 7 }, { x: 3, y: 7 }];
  const centre = { x: 5, y: 5 };
  const meanRadius = 2 * Math.SQRT2;
  let i = 0;
  const rand = () => ((i = (i * 7 + 3) % 11), i / 11);

  it("cuts perEdge triangles per hull edge, each flying away from the middle", () => {
    const shards = shatterShards(hull, centre, 3, rand);
    expect(shards).toHaveLength(12);
    for (const s of shards) {
      expect(s.points).toHaveLength(3);
      const cx = s.points.reduce((a, p) => a + p.x, 0) / 3;
      const cy = s.points.reduce((a, p) => a + p.y, 0) / 3;
      expect(cx).toBeCloseTo(0, 6);
      expect(cy).toBeCloseTo(0, 6);
      expect(Math.hypot(s.x - 5, s.y - 5)).toBeLessThan(meanRadius);
      expect((s.x - 5) * s.vx + (s.y - 5) * s.vy).toBeGreaterThan(0);
      const speed = Math.hypot(s.vx, s.vy);
      expect(speed).toBeGreaterThanOrEqual(0.6 * meanRadius - 1e-6);
      expect(speed).toBeLessThanOrEqual(1.2 * meanRadius + 1e-6);
    }
  });

  it("covers the hull: the pieces' areas add up to the square", () => {
    const area = (p: { x: number; y: number }[]) => Math.abs((p[1].x - p[0].x) * (p[2].y - p[0].y) - (p[2].x - p[0].x) * (p[1].y - p[0].y)) / 2;
    expect(shatterShards(hull, centre, 2, rand).reduce((a, s) => a + area(s.points), 0)).toBeCloseTo(16, 6);
  });

  it("is empty for a degenerate hull", () => {
    expect(shatterShards(hull.slice(0, 2), centre, 3, rand)).toEqual([]);
  });

  it("moves, turns and fades a piece over 1 s, and is gone outside it", () => {
    const shard = { x: 6, y: 5, points: [], vx: 2, vy: 0, spin: 3 };
    expect(shardFrame(shard, -1)).toBeNull();
    expect(shardFrame(shard, 0)).toEqual({ x: 6, y: 5, angle: 0, alpha: 1 });
    const half = shardFrame(shard, 500)!;
    expect(half.x).toBeCloseTo(7, 6);
    expect(half.y).toBeCloseTo(5, 6);
    expect(half.angle).toBeCloseTo(1.5, 6);
    expect(half.alpha).toBeCloseTo(0.5, 6);
    expect(shardFrame(shard, 1000)).toBeNull();
  });
});

describe("voidBytes", () => {
  it("packs the dust time and whether the pixel is inside the cube", () => {
    const out = voidBytes(new Float32Array([0, 0.5, 1, Infinity]));
    expect([...out]).toEqual([0, 255, 0, 255, 128, 255, 0, 255, 255, 255, 0, 255, 255, 0, 0, 255]);
  });

  it("reuses a buffer of the right size", () => {
    const buf = new Uint8Array(4);
    expect(voidBytes(new Float32Array([0.2]), buf)).toBe(buf);
  });
});

describe("mote looks", () => {
  it("gives each mote a size from 0.6 to 1.8, from a rand drawn after its velocity", () => {
    const seq = [0.5, 0.5, 0.5, 0, 0.5, 0.5, 0.5, 1];
    let k = 0;
    const rand = () => seq[k++ % seq.length];
    const times = dustTimes(pathMask(square, W, H), W, H, { x: 4, y: 4 }, 0);
    const [a, b] = spawnMotes(times, W, H, 2, rand);
    expect(a.size).toBeCloseTo(0.6, 6);
    expect(b.size).toBeCloseTo(1.8, 6);
    expect(a.vx).toBeCloseTo(0, 6);
    expect(a.vy).toBeCloseTo(-0.125, 6);
  });

  it("takes the colour of its grid cell, mixed 0.3 toward pale", () => {
    const pixels = new Uint8ClampedArray(2 * 1 * 4);
    pixels.set([255, 0, 0, 255, 0, 0, 255, 255]);
    const mote = { x: 0.75, y: 0.5, at: 0, vx: 0, vy: 0, size: 1 };
    const c = moteColor(pixels, 2, 1, mote);
    expect(c[0]).toBeCloseTo(0.3 * (240 / 255), 6);
    expect(c[1]).toBeCloseTo(0.3 * (232 / 255), 6);
    expect(c[2]).toBeCloseTo(0.7 + 0.3 * (238 / 255), 6);
    expect(moteColor(pixels, 2, 1, { ...mote, x: 0.1 })[0]).toBeCloseTo(0.7 + 0.3 * (240 / 255), 6);
    expect(moteColor(pixels, 2, 1, { ...mote, x: 1.4, y: -0.2 })[2]).toBeCloseTo(0.7 + 0.3 * (238 / 255), 6);
  });
});

describe("dust cube constants", () => {
  it("cuts 6 shards per edge and holds the glass colours", () => {
    expect(SHARDS_PER_EDGE).toBe(6);
    expect(GLASS).toEqual({
      core: [1, 1, 1], halo: [1, 0.67, 0.82], face: [1, 240 / 255, 248 / 255], void: [6 / 255, 6 / 255, 14 / 255], pale: [240 / 255, 232 / 255, 238 / 255],
      refract: 0.1, tint: 0.08, fresnel: 0.35, fresnelReach: 0.15,
    });
  });
});

describe("dustBusy", () => {
  const off = { hands: false, cube: 0, throw: 0, boom: 0, flash: 0, dust: 0, void: 0, room: 0, shatter: 0 };
  it("counts frames that draw the cube, boom, motes, shards or a flash", () => {
    expect(dustBusy({ ...off, hands: true, cube: 0.5 }, null)).toBe(true);
    expect(dustBusy({ ...off, throw: 1, boom: 0.5, void: 1 }, null)).toBe(true);
    expect(dustBusy({ ...off, throw: 1, boom: 1, dust: 1, void: 1 }, DUST_MS + MOTE_MS - 1)).toBe(true);
    expect(dustBusy({ ...off, shatter: 0.5 }, null)).toBe(true);
    expect(dustBusy({ ...off, flash: 0.3 }, null)).toBe(true);
  });

  it("does not count frames holding the void or the room alone", () => {
    expect(dustBusy({ ...off, throw: 1, boom: 1, dust: 1, void: 1 }, DUST_MS + MOTE_MS)).toBe(false);
    expect(dustBusy({ ...off, throw: 1, boom: 1, dust: 1, room: 1 }, 100)).toBe(false);
    expect(dustBusy({ ...off, boom: 1, shatter: 1 }, null)).toBe(false);
    expect(dustBusy(off, null)).toBe(false);
  });
});
