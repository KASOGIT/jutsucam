type Point = { x: number; y: number };
export type Bolt = { main: Point[]; branches: { from: number; points: Point[] }[] };
export type LightningFrame = { reach: number; alpha: number; strike: number };

export const BOLT_COUNT = 8;
const LIGHTNING_MS = 800;
const REACH_MS = 300;
const STRIKE_MS = 100;
const STEPS = 20;
const JAG = 0.06;
const BRANCHES = 2;
const BRANCH_STEPS = 8;
const BRANCH_LENGTH = 0.2;
// An eye at the frame edge would fire half its bolts along the border.
const EDGE_INSET = 0.02;

// Each tracked eye in px, else the frame center; eyes are fractions of the frame.
export function lightningOrigins(eyes: Point[], width: number, height: number): Point[] {
  if (!eyes.length) return [{ x: width / 2, y: height / 2 }];
  const inset = (v: number) => Math.min(1 - EDGE_INSET, Math.max(EDGE_INSET, v));
  return eyes.map((e) => ({ x: inset(e.x) * width, y: inset(e.y) * height }));
}

// Forked bolts from the origins to the frame edges, evenly spread around; the same seed gives the same bolts.
export function lightningBolts(origins: Point[], width: number, height: number, seed: number): Bolt[] {
  const rand = mulberry32(seed);
  const clamp = (p: Point) => ({ x: Math.min(width, Math.max(0, p.x)), y: Math.min(height, Math.max(0, p.y)) });
  // A jagged line of `steps` segments from a to b, pinned at a.
  const jagged = (a: Point, b: Point, steps: number): Point[] => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const points = [a];
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const off = (rand() * 2 - 1) * JAG * len * Math.sin(Math.PI * u);
      points.push(clamp({ x: a.x + dx * u + nx * off, y: a.y + dy * u + ny * off }));
    }
    return points;
  };
  const turn = rand() * ((2 * Math.PI) / BOLT_COUNT);
  return Array.from({ length: BOLT_COUNT }, (_, k) => {
    const o = origins[k % origins.length];
    const angle = turn + (k * 2 * Math.PI) / BOLT_COUNT + (rand() - 0.5) * 0.4;
    const main = jagged(o, edgePoint(o, angle, width, height), STEPS);
    const len = Math.hypot(main[STEPS].x - o.x, main[STEPS].y - o.y);
    const branches = Array.from({ length: BRANCHES }, () => {
      const from = Math.floor(STEPS * (0.3 + 0.4 * rand()));
      const start = main[from];
      const a = angle + (rand() < 0.5 ? -1 : 1) * (0.4 + 0.4 * rand());
      const to = clamp({ x: start.x + Math.cos(a) * len * BRANCH_LENGTH, y: start.y + Math.sin(a) * len * BRANCH_LENGTH });
      return { from, points: jagged(start, to, BRANCH_STEPS) };
    });
    return { main, branches };
  });
}

// At progress p over 800 ms: how far the bolts have reached, how bright they are, and which re-strike is showing.
export function lightningFrame(p: number): LightningFrame {
  const ms = p * LIGHTNING_MS;
  if (ms < REACH_MS) return { reach: ms / REACH_MS, alpha: 1, strike: 0 };
  const strike = 1 + Math.floor((ms - REACH_MS) / STRIKE_MS);
  const fade = Math.max(0, 1 - (ms - REACH_MS) / (LIGHTNING_MS - REACH_MS));
  // Every other strike dims: the crackle.
  return { reach: 1, alpha: fade * (strike % 2 ? 1 : 0.6), strike };
}

// Where a ray from o at the angle leaves the frame.
function edgePoint(o: Point, angle: number, width: number, height: number): Point {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const tx = c > 0 ? (width - o.x) / c : c < 0 ? -o.x / c : Infinity;
  const ty = s > 0 ? (height - o.y) / s : s < 0 ? -o.y / s : Infinity;
  const t = Math.min(tx, ty);
  return { x: Math.min(width, Math.max(0, o.x + c * t)), y: Math.min(height, Math.max(0, o.y + s * t)) };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
