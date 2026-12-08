// Crow flight in pixels, y down. One flight per crow in flight time s from 0 to 1: VANISH plays it
// forward (crows burst out of the body), REAPPEAR plays it backward (crows fly in and land).
export type Crow = { x0: number; y0: number; dx: number; dy: number; speed: number; delay: number; size: number; phase: number; rise: number };
export type CrowFrame = { x: number; y: number; size: number; heading: number; alpha: number; frame: number };
type Point = { x: number; y: number };

export const CROW_COUNT = 2000;
const PERSON = 0.5;
const UP_BIAS = 0.5;
const MIN_SPEED = 0.6;
const SPEED_RANGE = 0.8;
const MAX_DELAY = 0.4;
const SPAN = 0.4;
const MIN_SIZE_720 = 18;
const SIZE_RANGE_720 = 24;
const RISE = 0.25;
const FADE_IN = 0.15;
const FADE_OUT = 0.3;
const FLAPS = 6;
const FRAMES = 4;

// `count` random person pixels (confidence >= 0.5), as normalized pixel centers.
export function sampleMaskPoints(mask: Float32Array, width: number, height: number, count: number, rand: () => number): Point[] {
  const person: number[] = [];
  for (let i = 0; i < width * height; i++) if (mask[i] >= PERSON) person.push(i);
  if (!person.length) return [];
  return Array.from({ length: count }, () => {
    const i = person[Math.floor(rand() * person.length)];
    return { x: ((i % width) + 0.5) / width, y: (Math.floor(i / width) + 0.5) / height };
  });
}

export function spawnCrows(points: Point[], width: number, height: number, rand: () => number, delays?: number[]): Crow[] {
  if (!points.length) return [];
  const px = points.map((p) => ({ x: p.x * width, y: p.y * height }));
  const cx = px.reduce((a, p) => a + p.x, 0) / px.length;
  const cy = px.reduce((a, p) => a + p.y, 0) / px.length;
  return px.map((p, i) => {
    const away = Math.hypot(p.x - cx, p.y - cy);
    const ux = away > 1e-6 ? (p.x - cx) / away : 0;
    const uy = (away > 1e-6 ? (p.y - cy) / away : -1) - UP_BIAS;
    const n = Math.hypot(ux, uy);
    return {
      x0: p.x,
      y0: p.y,
      dx: ux / n,
      dy: uy / n,
      speed: (MIN_SPEED + SPEED_RANGE * rand()) * width,
      delay: delays ? delays[i] : MAX_DELAY * rand(),
      size: ((MIN_SIZE_720 + SIZE_RANGE_720 * rand()) * height) / 720,
      phase: rand(),
      rise: RISE * width,
    };
  });
}

export function crowFrame(crow: Crow, s: number, reverse: boolean): CrowFrame | null {
  const local = (s - crow.delay) / SPAN;
  if (local <= 0 || local >= 1) return null;
  const vx = crow.dx * crow.speed;
  const vy = crow.dy * crow.speed - 2 * crow.rise * local;
  return {
    x: crow.x0 + crow.dx * crow.speed * local,
    y: crow.y0 + crow.dy * crow.speed * local - crow.rise * local * local,
    size: crow.size * (0.6 + 0.6 * local),
    heading: Math.atan2(vy, vx) + (reverse ? Math.PI : 0),
    alpha: Math.min(1, local / FADE_IN, (1 - local) / FADE_OUT),
    frame: Math.floor((crow.phase + local * FLAPS) * FRAMES) % FRAMES,
  };
}

const SPAWN_WINDOW = 0.1;
const TRAIL_STEP = 0.012;
const TRAIL_ALPHA = [0.35, 0.15];

// Crows spawned late would appear mid-flight all at once: only spawn at the start of a phase.
export function canSpawnCrows(s: number, reverse: boolean): boolean {
  return reverse ? s >= 1 - SPAWN_WINDOW : s <= SPAWN_WINDOW;
}

// Motion blur: fading copies where the crow was a moment ago, oldest first, then the crow.
export function crowTrail(crow: Crow, s: number, reverse: boolean): CrowFrame[] {
  const frames: CrowFrame[] = [];
  for (let i = TRAIL_ALPHA.length; i >= 1; i--) {
    const f = crowFrame(crow, reverse ? s + i * TRAIL_STEP : s - i * TRAIL_STEP, reverse);
    if (f) frames.push({ ...f, alpha: f.alpha * TRAIL_ALPHA[i - 1] });
  }
  const f = crowFrame(crow, s, reverse);
  if (f) frames.push(f);
  return f ? frames : [];
}
