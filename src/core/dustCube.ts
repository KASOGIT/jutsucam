import type { Anchor, Point } from "./blade";
import { CHARGE_MS, type VanishState } from "./vanishStateMachine";

export type DustCubeStep = { hands: boolean; cube: number; throw: number; boom: number; flash: number; dust: number; void: number; room: number; shatter: number };
// A mote of dust in mask-normalised coordinates (0 to 1); `at` is the dust progress at which it breaks off.
export type Mote = { x: number; y: number; at: number; vx: number; vy: number; size: number };
export type MoteFrame = { x: number; y: number; alpha: number };
export type Shard = { x: number; y: number; points: Point[]; vx: number; vy: number; spin: number };
export type ShardFrame = { x: number; y: number; angle: number; alpha: number };
export type Sparkle = { angle: number; radius: number; alpha: number };

// Inside the 2.5 s VANISH: the throw, the boom with its flash, then the cube turns to dust.
const THROW_MS = 600;
const BOOM_MS = 300;
const FLASH_MS = 200;
export const DUST_MS = 1400;
const DUST_AT = THROW_MS + BOOM_MS;
// VANISHED: the void fades into the empty room. REAPPEAR: the cube reforms, then shatters with a flash.
const ROOM_MS = 800;
const REFORM_MS = 500;
const SHATTER_AT = 600;
const SHATTER_FLASH_MS = 150;
export const SHATTER_MS = 1000;
// Shard speed, as shares of the hull's mean radius per second.
const SHARD_SPEED: [number, number] = [0.6, 1.2];
export const MOTE_MS = 900;
// The soft edge of the dust front, as a share of its progress.
export const DUST_FRONT_SOFT = 0.08;
// Where the thrown cube lands: its centre this share of the frame height above the hands, kept in the
// middle band of the frame, with a half side enclosing head and torso.
const TARGET_RISE = 0.15;
const TARGET_HALF = 0.55;
const TARGET_X: [number, number] = [0.3, 0.7];
const TARGET_Y: [number, number] = [0.35, 0.65];
// The cube is seen tilted forward and canted a little, like the reference frames.
const TILT = 0.5;
const CANT = 0.25;

const ramp = (elapsed: number, duration: number) => Math.min(1, Math.max(0, elapsed / duration));
const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));

export function createDustCubeController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): DustCubeStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const e = tMs - enteredMs;
      const off = { hands: false, cube: 0, throw: 0, boom: 0, flash: 0, dust: 0, void: 0, room: 0, shatter: 0 };
      const held = { ...off, throw: 1, boom: 1, dust: 1 };
      switch (state) {
        case "IDLE":
          return off;
        case "CHARGING":
          return { ...off, hands: true, cube: ramp(e, CHARGE_MS) };
        case "VANISH": {
          const dust = ramp(e - DUST_AT, DUST_MS);
          return {
            hands: false,
            cube: 1 - dust,
            throw: ramp(e, THROW_MS),
            boom: ramp(e - THROW_MS, BOOM_MS),
            flash: e < THROW_MS ? 0 : 1 - ramp(e - THROW_MS, FLASH_MS),
            dust,
            void: 1,
            room: 0,
            shatter: 0,
          };
        }
        case "VANISHED": {
          const room = ramp(e, ROOM_MS);
          // The room fades in over the full void: a void fading out under it would let the person show through.
          return { ...held, room, void: room < 1 ? 1 : 0 };
        }
        case "REAPPEAR":
          if (e < SHATTER_AT) return { ...held, cube: ramp(e, REFORM_MS), room: 1 };
          return { ...held, flash: 1 - ramp(e - SHATTER_AT, SHATTER_FLASH_MS), shatter: ramp(e - SHATTER_AT, SHATTER_MS) };
      }
    },
  };
}

// The person's middle, read from the clasped hands at chest height.
export function cubeTarget(anchor: Anchor, width: number, height: number): Anchor {
  return {
    x: clamp(anchor.x, [TARGET_X[0] * width, TARGET_X[1] * width]),
    y: clamp(anchor.y - TARGET_RISE * height, [TARGET_Y[0] * height, TARGET_Y[1] * height]),
    r: TARGET_HALF * height,
  };
}

// The cube in flight: fast off the hands, settling on the person.
export function throwAnchor(from: Anchor, to: Anchor, u: number): Anchor {
  if (u >= 1) return to;
  const k = 1 - (1 - u) ** 3;
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, r: from.r + (to.r - from.r) * k };
}

const CORNERS_3D = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];

// A cube of half side r turned by spin about the vertical, tilted forward and canted, seen flat on.
export function cubeVertices(center: Anchor, spin: number): Point[] {
  const [cs, ss] = [Math.cos(spin), Math.sin(spin)];
  const [ct, st] = [Math.cos(TILT), Math.sin(TILT)];
  const [cc, sc] = [Math.cos(CANT), Math.sin(CANT)];
  return CORNERS_3D.map(([a, b, c]) => {
    const x1 = a * cs + c * ss;
    const z1 = -a * ss + c * cs;
    const y2 = b * ct - z1 * st;
    return { x: center.x + (x1 * cc - y2 * sc) * center.r, y: center.y + (x1 * sc + y2 * cc) * center.r };
  });
}

// A sparkle drifting around the charging cube: its own orbit speed, distance and twinkle.
export function sparkleFrame(i: number, tMs: number): Sparkle {
  const seed = hash(i, 7);
  const s = tMs / 1000;
  const direction = i % 2 ? 1 : -1;
  return {
    angle: seed * 2 * Math.PI + direction * s * (0.4 + 0.6 * hash(i, 11)),
    radius: 1.2 + 0.7 * hash(i, 13),
    alpha: 0.5 + 0.5 * Math.sin(s * (2 + 3 * hash(i, 17)) + seed * 2 * Math.PI),
  };
}

// Vertices 0-3 are the front ring, 4-7 the back ring in the same order.
export const CUBE_EDGES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// Monotone chain; clockwise on screen (y down). pathMask accepts either winding.
export function convexHull(points: Point[]): Point[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y).filter((p, i, a) => i === 0 || p.x !== a[i - 1].x || p.y !== a[i - 1].y);
  if (sorted.length < 3) return sorted;
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

// 1 for each pixel whose centre is inside the convex hull (edges included), else 0.
export function pathMask(hull: Point[], width: number, height: number, out?: Float32Array): Float32Array {
  const mask = out && out.length === width * height ? out : new Float32Array(width * height);
  mask.fill(0);
  if (hull.length < 3) return mask;
  // The sign of the turn is the same for every edge when a point is inside a convex polygon.
  let area = 0;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    area += a.x * b.y - b.x * a.y;
  }
  const sign = Math.sign(area);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      let inside = true;
      for (let i = 0; i < hull.length && inside; i++) {
        const a = hull[i];
        const b = hull[(i + 1) % hull.length];
        if (((b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x)) * sign < 0) inside = false;
      }
      if (inside) mask[y * width + x] = 1;
    }
  }
  return mask;
}

function hash(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// When each pixel inside the cube turns to dust, 0 to 1: its distance from the middle over the farthest
// one's, blended with noise so the front crumbles. Outside the cube, never (Infinity).
export function dustTimes(path: Float32Array, width: number, height: number, center: Point, noise: number, out?: Float32Array): Float32Array {
  const times = out && out.length === width * height ? out : new Float32Array(width * height);
  let farthest = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!path[i]) {
        times[i] = Infinity;
        continue;
      }
      times[i] = Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y);
      farthest = Math.max(farthest, times[i]);
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (times[i] !== Infinity) times[i] = (farthest ? times[i] / farthest : 0) * (1 - noise) + hash(x, y) * noise;
    }
  }
  return times;
}

// The dust at progress s: 255 where the front has passed, a soft edge at the front, 0 elsewhere.
export function dustAlpha(times: Float32Array, s: number, out?: Uint8ClampedArray): Uint8ClampedArray {
  const alpha = out && out.length === times.length ? out : new Uint8ClampedArray(times.length);
  const front = s * (1 + DUST_FRONT_SOFT);
  for (let i = 0; i < times.length; i++) alpha[i] = Math.min(1, Math.max(0, (front - times[i]) / DUST_FRONT_SOFT)) * 255;
  return alpha;
}

// Motes on random pixels of the path, each breaking off when the dust reaches it, drifting up and away,
// each its own size (a share of the base mote size).
export function spawnMotes(times: Float32Array, width: number, height: number, count: number, rand: () => number): Mote[] {
  const inside: number[] = [];
  for (let i = 0; i < times.length; i++) if (times[i] <= 1) inside.push(i);
  if (!inside.length) return [];
  return Array.from({ length: count }, () => {
    const i = inside[Math.min(inside.length - 1, Math.floor(rand() * inside.length))];
    const x = i % width;
    const y = Math.floor(i / width);
    return { x: (x + 0.5) / width, y: (y + 0.5) / height, at: times[i], vx: (rand() - 0.5) * 0.2, vy: -0.05 - 0.15 * rand(), size: 0.6 + 1.2 * rand() };
  });
}

// Velocities are per second; the mote fades out over its life.
export function moteFrame(mote: Mote, ageMs: number): MoteFrame | null {
  if (ageMs < 0 || ageMs >= MOTE_MS) return null;
  const s = ageMs / 1000;
  return { x: mote.x + mote.vx * s, y: mote.y + mote.vy * s, alpha: 1 - ageMs / MOTE_MS };
}

// The cube's outline cut into triangles fanned from its middle, perEdge along each hull edge, each set to fly
// straight away from the middle.
export function shatterShards(hull: Point[], center: Point, perEdge: number, rand: () => number): Shard[] {
  if (hull.length < 3) return [];
  const radius = hull.reduce((sum, p) => sum + Math.hypot(p.x - center.x, p.y - center.y), 0) / hull.length;
  const shards: Shard[] = [];
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length];
    for (let k = 0; k < perEdge; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / perEdge, y: a.y + ((b.y - a.y) * k) / perEdge };
      const q = { x: a.x + ((b.x - a.x) * (k + 1)) / perEdge, y: a.y + ((b.y - a.y) * (k + 1)) / perEdge };
      const x = (center.x + p.x + q.x) / 3;
      const y = (center.y + p.y + q.y) / 3;
      const out = Math.hypot(x - center.x, y - center.y) || 1;
      const speed = radius * (SHARD_SPEED[0] + (SHARD_SPEED[1] - SHARD_SPEED[0]) * rand());
      shards.push({
        x,
        y,
        points: [center, p, q].map((v) => ({ x: v.x - x, y: v.y - y })),
        vx: ((x - center.x) / out) * speed,
        vy: ((y - center.y) / out) * speed,
        spin: (rand() - 0.5) * 6,
      });
    }
  });
  return shards;
}

// Velocities and spin are per second; the piece fades out over the shatter.
export function shardFrame(shard: Shard, ageMs: number): ShardFrame | null {
  if (ageMs < 0 || ageMs >= SHATTER_MS) return null;
  const s = ageMs / 1000;
  return { x: shard.x + shard.vx * s, y: shard.y + shard.vy * s, angle: shard.spin * s, alpha: 1 - ageMs / SHATTER_MS };
}

export const SHARDS_PER_EDGE = 6;

// The GL look: a white core, a pink halo on the edges, the faces' tint, the void, the pale of dust; the
// glass shifts what is under it toward its middle by refract x alpha, tints it by tint x alpha, and lights
// its border with fresnel x alpha fading over fresnelReach of its half side.
export const GLASS = {
  core: [1, 1, 1] as [number, number, number],
  halo: [1, 0.67, 0.82] as [number, number, number],
  face: [1, 240 / 255, 248 / 255] as [number, number, number],
  void: [6 / 255, 6 / 255, 14 / 255] as [number, number, number],
  pale: [240 / 255, 232 / 255, 238 / 255] as [number, number, number],
  refract: 0.1,
  tint: 0.08,
  fresnel: 0.35,
  fresnelReach: 0.15,
};
const MOTE_PALE = 0.3;

// The void mask for the GL pass: R the dust time (capped at 1), G 255 inside the cube.
export function voidBytes(times: Float32Array, out?: Uint8Array): Uint8Array {
  const bytes = out && out.length === times.length * 4 ? out : new Uint8Array(times.length * 4);
  for (let i = 0; i < times.length; i++) {
    const inside = times[i] !== Infinity;
    bytes[i * 4] = Math.round(Math.min(1, times[i]) * 255);
    bytes[i * 4 + 1] = inside ? 255 : 0;
    bytes[i * 4 + 2] = 0;
    bytes[i * 4 + 3] = 255;
  }
  return bytes;
}

// A mote's colour, 0 to 1: the frame's grid cell under it (RGBA at grid size), mixed toward pale.
export function moteColor(pixels: Uint8ClampedArray, width: number, height: number, mote: Mote): [number, number, number] {
  const x = Math.min(width - 1, Math.max(0, Math.floor(mote.x * width)));
  const y = Math.min(height - 1, Math.max(0, Math.floor(mote.y * height)));
  const i = (y * width + x) * 4;
  return [0, 1, 2].map((c) => (1 - MOTE_PALE) * (pixels[i + c] / 255) + MOTE_PALE * GLASS.pale[c]) as [number, number, number];
}

// Whether this frame draws anything that moves (cube, boom, flying motes, shards, a flash): only those
// frames count toward the lite switch; a frame holding the void or the room alone is cheap.
export function dustBusy(step: DustCubeStep, moteClockMs: number | null): boolean {
  const motes = step.void > 0 && moteClockMs !== null && moteClockMs < DUST_MS + MOTE_MS;
  return step.cube > 0 || (step.boom > 0 && step.boom < 1) || motes || (step.shatter > 0 && step.shatter < 1) || step.flash > 0;
}
