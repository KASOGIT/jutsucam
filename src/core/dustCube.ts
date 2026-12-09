import type { Anchor, Point } from "./blade";
import { CHARGE_MS, type VanishState } from "./vanishStateMachine";

export type Corner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";
export type DustCubeStep = { hands: boolean; segmenter: boolean; cube: number; aim: boolean; extend: number; flash: number; dust: number; void: number };
// A mote of dust in mask-normalised coordinates (0 to 1); `at` is the dust progress at which it breaks off.
export type Mote = { x: number; y: number; at: number; vx: number; vy: number };
export type MoteFrame = { x: number; y: number; alpha: number };

// Inside the 2.5 s VANISH: aim, the prism extends to the corner, a flash, then the path turns to dust.
const AIM_MS = 300;
const EXTEND_MS = 600;
const FLASH_MS = 200;
export const DUST_MS = 1400;
const FLASH_AT = AIM_MS + EXTEND_MS;
const DUST_AT = FLASH_AT + FLASH_MS;
const RETURN_MS = 1200;
export const MOTE_MS = 900;
// A corner must beat the current one by this much cosine to take over the aim.
const AIM_HYSTERESIS = 0.1;
// Opposed hands cancel out: below this share of their mean length the direction is unreadable.
const MIN_AGREEMENT = 0.25;
// The cube's half side as a share of the hand size, and how much the far face widens at the corner.
const CUBE_HALF = 0.9;
const WIDEN = 2.5;
// The share of a pixel's dust time given to noise, and the soft edge of the dust front.
const DUST_SOFT = 0.08;
const WRIST = 0;
const KNUCKLE = 9;

const ramp = (elapsed: number, duration: number) => Math.min(1, Math.max(0, elapsed / duration));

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
      const off = { hands: false, segmenter: false, cube: 0, aim: false, extend: 0, flash: 0, dust: 0, void: 0 };
      const held = { ...off, segmenter: true, cube: 1, extend: 1, dust: 1, void: 1 };
      switch (state) {
        case "IDLE":
          return off;
        case "CHARGING":
          return { ...off, hands: true, segmenter: true, cube: ramp(e, CHARGE_MS) };
        case "VANISH":
          return {
            ...off,
            hands: e < AIM_MS,
            segmenter: true,
            cube: 1,
            aim: e < AIM_MS,
            extend: ramp(e - AIM_MS, EXTEND_MS),
            flash: e < FLASH_AT ? 0 : 1 - ramp(e - FLASH_AT, FLASH_MS),
            dust: ramp(e - DUST_AT, DUST_MS),
            void: 1,
          };
        case "VANISHED":
          return held;
        case "REAPPEAR": {
          const fade = 1 - ramp(e, RETURN_MS);
          return { ...held, segmenter: fade > 0, cube: fade, void: fade };
        }
      }
    },
  };
}

// Unit mean of wrist-to-knuckle over the hands seen, in pixels; null when none, or when they disagree.
export function pointDirection(hands: Point[][], width: number, height: number): Point | null {
  let x = 0, y = 0, lengths = 0;
  for (const h of hands) {
    const dx = (h[KNUCKLE].x - h[WRIST].x) * width;
    const dy = (h[KNUCKLE].y - h[WRIST].y) * height;
    x += dx;
    y += dy;
    lengths += Math.hypot(dx, dy);
  }
  const length = Math.hypot(x, y);
  if (!hands.length || length === 0 || length < MIN_AGREEMENT * lengths) return null;
  return { x: x / length, y: y / length };
}

export function cornerPoint(corner: Corner, width: number, height: number): Point {
  return { x: corner.endsWith("Right") ? width : 0, y: corner.startsWith("bottom") ? height : 0 };
}

const CORNERS: Corner[] = ["topLeft", "topRight", "bottomLeft", "bottomRight"];

// The corner whose direction from the hands best matches dir, sticky by a margin; with no dir, the last
// corner, else the top corner on the far side of the hands.
export function aimCorner(from: Point, dir: Point | null, width: number, height: number, last: Corner | null): Corner {
  if (!dir) return last ?? (from.x < width / 2 ? "topRight" : "topLeft");
  const cosine = (c: Corner) => {
    const p = cornerPoint(c, width, height);
    const dx = p.x - from.x;
    const dy = p.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    return (dx * dir.x + dy * dir.y) / length;
  };
  const best = CORNERS.reduce((a, b) => (cosine(b) > cosine(a) ? b : a));
  return last && cosine(best) - cosine(last) <= AIM_HYSTERESIS ? last : best;
}

// Vertices 0-3 are the near face, 4-7 the far face in the same order.
export const CUBE_EDGES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// The cube between the hands stretched into a prism: the near face stays on the hands; the far face starts
// one cube depth up and to the right (an oblique view) and slides to the corner by u, widening as it goes.
export function prismVertices(anchor: Anchor, corner: Point, u: number, roll: number): Point[] {
  const half = anchor.r * CUBE_HALF;
  const cos = Math.cos(roll);
  const sin = Math.sin(roll);
  const square = (cx: number, cy: number, s: number) =>
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: cx + (a * cos - b * sin) * s, y: cy + (a * sin + b * cos) * s }));
  const depth = half * 0.5;
  const fx = anchor.x + depth * (1 - u) + (corner.x - anchor.x) * u;
  const fy = anchor.y - depth * (1 - u) + (corner.y - anchor.y) * u;
  return [...square(anchor.x, anchor.y, half), ...square(fx, fy, half * (1 + (WIDEN - 1) * u))];
}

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

// When each pixel of the path turns to dust, 0 to 1: its place along the line from the hands to the corner,
// blended with noise so the front crumbles. Outside the path, never (Infinity).
export function dustTimes(path: Float32Array, width: number, height: number, from: Point, to: Point, noise: number, out?: Float32Array): Float32Array {
  const times = out && out.length === width * height ? out : new Float32Array(width * height);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length2 = dx * dx + dy * dy || 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!path[i]) {
        times[i] = Infinity;
        continue;
      }
      const along = Math.min(1, Math.max(0, ((x + 0.5 - from.x) * dx + (y + 0.5 - from.y) * dy) / length2));
      times[i] = along * (1 - noise) + hash(x, y) * noise;
    }
  }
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
