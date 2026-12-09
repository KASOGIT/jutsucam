import type { Anchor, Point } from "./blade";
import { type VanishState } from "./vanishStateMachine";

export type DustCubeStep = { hands: boolean; cube: number; throw: number; boom: number; flash: number; dust: number; void: number };
// A mote of dust in mask-normalised coordinates (0 to 1); `at` is the dust progress at which it breaks off.
export type Mote = { x: number; y: number; at: number; vx: number; vy: number };
export type MoteFrame = { x: number; y: number; alpha: number };
export type Sparkle = { angle: number; radius: number; alpha: number };

export const DUST_MS = 1400;
export const MOTE_MS = 900;
const DUST_SOFT = 0.08;

export function createDustCubeController() {
  return {
    update(_next: VanishState, _tMs: number): DustCubeStep {
      return { hands: false, cube: 0, throw: 0, boom: 0, flash: 0, dust: 0, void: 0 };
    },
  };
}

export function cubeTarget(anchor: Anchor, _width: number, _height: number): Anchor {
  return anchor;
}

export function throwAnchor(from: Anchor, _to: Anchor, _u: number): Anchor {
  return from;
}

export function cubeVertices(center: Anchor, _spin: number): Point[] {
  return Array.from({ length: 8 }, () => ({ x: center.x, y: center.y }));
}

export function sparkleFrame(_i: number, _tMs: number): Sparkle {
  return { angle: 0, radius: 0, alpha: 0 };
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

export function dustTimes(path: Float32Array, width: number, height: number, _center: Point, _noise: number, out?: Float32Array): Float32Array {
  const times = out && out.length === width * height ? out : new Float32Array(width * height);
  for (let i = 0; i < times.length; i++) times[i] = path[i] ? 0 : Infinity;
  return times;
}

// The dust at progress s: 255 where the front has passed, a soft edge at the front, 0 elsewhere.
export function dustAlpha(times: Float32Array, s: number, out?: Uint8ClampedArray): Uint8ClampedArray {
  const alpha = out && out.length === times.length ? out : new Uint8ClampedArray(times.length);
  const front = s * (1 + DUST_SOFT);
  for (let i = 0; i < times.length; i++) alpha[i] = Math.min(1, Math.max(0, (front - times[i]) / DUST_SOFT)) * 255;
  return alpha;
}

// Motes on random pixels of the path, each breaking off when the dust reaches it, drifting up and away.
export function spawnMotes(times: Float32Array, width: number, height: number, count: number, rand: () => number): Mote[] {
  const inside: number[] = [];
  for (let i = 0; i < times.length; i++) if (times[i] <= 1) inside.push(i);
  if (!inside.length) return [];
  return Array.from({ length: count }, () => {
    const i = inside[Math.min(inside.length - 1, Math.floor(rand() * inside.length))];
    const x = i % width;
    const y = Math.floor(i / width);
    return { x: (x + 0.5) / width, y: (y + 0.5) / height, at: times[i], vx: (rand() - 0.5) * 0.2, vy: -0.05 - 0.15 * rand() };
  });
}

// Velocities are per second; the mote fades out over its life.
export function moteFrame(mote: Mote, ageMs: number): MoteFrame | null {
  if (ageMs < 0 || ageMs >= MOTE_MS) return null;
  const s = ageMs / 1000;
  return { x: mote.x + mote.vx * s, y: mote.y + mote.vy * s, alpha: 1 - ageMs / MOTE_MS };
}
