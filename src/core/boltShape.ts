import type { Anchor, Point } from "./blade";
import { mulberry32 } from "./random";

// The blade's bolts: a few staggered slots, each holding one shape for its life, so the blade crawls
// rather than jumping. Each bolt is a midpoint-displaced line leaning forward, with up to two forks.
// GL instances: x0, y0, x1, y1; width, alpha, caps (1 at the polyline start, 2 at its end), unused; then the
// joint bisectors at the start and the end (zero at a cap), which split each joint between its two segments.
export const BOLT_FLOATS = 12;
export const BOLT_SLOTS = 5;
export const BOLT_LIFE_MS = 200;
const SLOT_STEP_MS = BOLT_LIFE_MS / BOLT_SLOTS;
const GROW = 0.3;
const SPREAD = 1;
const ROUGH = 0.22;
const MAIN_LEVELS = 4;
const BRANCH_LEVELS = 3;
const WIDTH = 0.07;
const TIP_WIDTH = 0.3;
const BRANCH_LEN = 0.35;
const FACE_REACH = 10;

export type Bolt = { points: Point[]; widths: number[] };
export type BoltSet = { main: Bolt; branches: Bolt[] };

export function boltSlot(slot: number, tMs: number, base: number): { seed: number; age: number } {
  const shifted = tMs + slot * SLOT_STEP_MS;
  const cycle = Math.floor(shifted / BOLT_LIFE_MS);
  return { seed: base + slot + BOLT_SLOTS * cycle, age: shifted - cycle * BOLT_LIFE_MS };
}

export function boltLife(age: number): { reach: number; alpha: number } {
  const grow = GROW * BOLT_LIFE_MS;
  if (age < grow) return { reach: age / grow, alpha: 1 };
  return { reach: 1, alpha: Math.max(0, 1 - (age - grow) / (BOLT_LIFE_MS - grow)) };
}

// Each new midpoint moves across its segment by up to ROUGH of the segment's straight length.
function displace(a: Point, b: Point, levels: number, rand: () => number): Point[] {
  let points = [a, b];
  let straight = Math.hypot(b.x - a.x, b.y - a.y);
  for (let level = 0; level < levels; level++) {
    const next: Point[] = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1];
      const q = points[i];
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const side = (rand() * 2 - 1) * ROUGH * straight;
      next.push({ x: (p.x + q.x) / 2 - ((q.y - p.y) / len) * side, y: (p.y + q.y) / 2 + ((q.x - p.x) / len) * side }, q);
    }
    points = next;
    straight /= 2;
  }
  return points;
}

const taper = (n: number, w0: number) => Array.from({ length: n }, (_, i) => w0 * (1 - (1 - TIP_WIDTH) * (i / (n - 1))));

export function bladeBolt(anchor: Anchor, dir: Point, power: number, seed: number): BoltSet {
  const rand = mulberry32(seed);
  const angle = Math.atan2(dir.y, dir.x) + (rand() * 2 - 1) * SPREAD;
  const len = anchor.r * (2 + 2 * rand()) * (0.5 + 0.5 * power);
  const start = { x: anchor.x, y: anchor.y };
  const points = displace(start, { x: anchor.x + Math.cos(angle) * len, y: anchor.y + Math.sin(angle) * len }, MAIN_LEVELS, rand);
  const main = { points, widths: taper(points.length, WIDTH * anchor.r) };
  const branches: Bolt[] = [];
  const forks = Math.floor(rand() * 3);
  for (let f = 0; f < forks; f++) {
    const k = 4 + Math.floor(rand() * 9);
    const turn = (rand() < 0.5 ? -1 : 1) * (0.4 + 0.5 * rand());
    const from = points[k];
    const a = angle + turn;
    const bl = BRANCH_LEN * len;
    const bp = displace(from, { x: from.x + Math.cos(a) * bl, y: from.y + Math.sin(a) * bl }, BRANCH_LEVELS, rand);
    branches.push({ points: bp, widths: taper(bp.length, 0.5 * main.widths[k]) });
  }
  return { main, branches };
}

// The throw's strike: one long bolt from the hand to the frame edge, forking on the way.
const STRIKE_LEVELS = 6;
const STRIKE_WIDTH = 0.12;
const STRIKE_FORKS = 4;
const STRIKE_BRANCH = 0.25;
const STRIKE_BRANCH_LEVELS = 4;
const STRIKE_GROW_MS = 80;
const STRIKE_HOLD_MS = 150;
const STRIKE_LIFE_MS = 500;

export function strikeBolt(anchor: Anchor, dir: Point, width: number, height: number, seed: number): BoltSet {
  const rand = mulberry32(seed);
  // Distance to the first frame edge along dir; at least 4 hand sizes, for a hand just past an edge pointing out.
  const edge = (p: number, d: number, size: number) => (d > 0 ? (size - p) / d : d < 0 ? -p / d : Infinity);
  const len = Math.max(4 * anchor.r, Math.min(edge(anchor.x, dir.x, width), edge(anchor.y, dir.y, height)));
  const start = { x: anchor.x, y: anchor.y };
  const points = displace(start, { x: anchor.x + dir.x * len, y: anchor.y + dir.y * len }, STRIKE_LEVELS, rand);
  const main = { points, widths: taper(points.length, STRIKE_WIDTH * anchor.r) };
  const angle = Math.atan2(dir.y, dir.x);
  const branches: Bolt[] = [];
  const forks = Math.floor(rand() * (STRIKE_FORKS + 1));
  for (let f = 0; f < forks; f++) {
    const k = 8 + Math.floor(rand() * 49);
    const a = angle + (rand() < 0.5 ? -1 : 1) * (0.3 + 0.5 * rand());
    const from = points[k];
    const bl = STRIKE_BRANCH * len;
    const bp = displace(from, { x: from.x + Math.cos(a) * bl, y: from.y + Math.sin(a) * bl }, STRIKE_BRANCH_LEVELS, rand);
    branches.push({ points: bp, widths: taper(bp.length, 0.5 * main.widths[k]) });
  }
  return { main, branches };
}

export function strikeLife(age: number): { reach: number; alpha: number } {
  const reach = Math.min(1, age / STRIKE_GROW_MS);
  if (age < STRIKE_HOLD_MS) return { reach, alpha: 1 };
  return { reach, alpha: Math.max(0, 1 - (age - STRIKE_HOLD_MS) / (STRIKE_LIFE_MS - STRIKE_HOLD_MS)) };
}

export function forward(face: Point | null, anchor: Point): Point {
  if (!face) return { x: 0, y: -1 };
  const dx = anchor.x - face.x;
  const dy = anchor.y - face.y;
  const len = Math.hypot(dx, dy);
  return len > 0 ? { x: dx / len, y: dy / len } : { x: 0, y: -1 };
}

// The blade's light on the face: stronger as the hand comes closer, gone at FACE_REACH hand sizes.
export function faceLight(anchor: Anchor, face: Anchor, power: number): { x: number; y: number; radius: number; intensity: number } {
  const d = Math.hypot(face.x - anchor.x, face.y - anchor.y);
  const near = Math.min(1, Math.max(0, 1 - d / (FACE_REACH * anchor.r)));
  return { x: face.x, y: face.y, radius: 1.6 * face.r, intensity: 0.5 * power * near };
}
