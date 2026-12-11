// Crow flight in pixels, y down. One flight per crow in flight time s from 0 to 1: VANISH plays it
// forward (crows burst out of the body), REAPPEAR plays it backward (crows fly in and land).
// Three tiers by spawn index: a swarm, mid-size crows, then a few heroes flying at the camera, drawn last.
export type CrowTier = "swarm" | "mid" | "hero";
export type Crow = {
  x0: number; y0: number; dx: number; dy: number; speed: number; delay: number; size: number; phase: number; rise: number;
  tier: CrowTier; turn: number; flaps: number;
};
export type CrowFrame = { x: number; y: number; size: number; heading: number; alpha: number; frame: number; roll: number };
type Point = { x: number; y: number };

const TIERS: { tier: CrowTier; count: number; minSize: number; maxSize: number }[] = [
  { tier: "swarm", count: 480, minSize: 48, maxSize: 88 },
  { tier: "mid", count: 100, minSize: 88, maxSize: 150 },
  { tier: "hero", count: 20, minSize: 160, maxSize: 240 },
];
export const CROW_COUNT = TIERS.reduce((n, t) => n + t.count, 0);
const PERSON = 0.5;
const UP_BIAS = 0.5;
const MIN_SPEED = 0.6;
const SPEED_RANGE = 0.8;
const HERO_MIN_SPEED = 0.3;
const HERO_SPEED_RANGE = 0.3;
const MAX_DELAY = 0.4;
const SPAN = 0.4;
const RISE = 0.25;
const MAX_TURN = 0.8;
const MIN_FLAPS = 2.5;
const FLAPS_RANGE = 1;
const ROLL_PER_TURN = 0.75;
const FADE_IN = 0.15;
const FADE_OUT = 0.3;
const TOP_FRAMES = 8;
const FRONT_FIRST = 8;
const FRONT_FRAMES = 4;
const GLIDE_FRAME = 9;
const GLIDE_FROM = 0.7;
// Played backward a hero flies away from the camera: it shows its back, frames 15 to 18.
const BACK_FIRST = 15;
const BACK_GLIDE = 16;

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

function tierAt(i: number) {
  let first = 0;
  for (const t of TIERS) {
    if (i < first + t.count) return t;
    first += t.count;
  }
  return TIERS[TIERS.length - 1];
}

export function spawnCrows(points: Point[], width: number, height: number, rand: () => number, delays?: number[]): Crow[] {
  if (!points.length) return [];
  const px = points.map((p) => ({ x: p.x * width, y: p.y * height }));
  const cx = px.reduce((a, p) => a + p.x, 0) / px.length;
  const cy = px.reduce((a, p) => a + p.y, 0) / px.length;
  return px.map((p, i) => {
    const { tier, minSize, maxSize } = tierAt(i);
    const away = Math.hypot(p.x - cx, p.y - cy);
    const ux = away > 1e-6 ? (p.x - cx) / away : 0;
    const uy = (away > 1e-6 ? (p.y - cy) / away : -1) - UP_BIAS;
    const n = Math.hypot(ux, uy);
    const speed = tier === "hero" ? HERO_MIN_SPEED + HERO_SPEED_RANGE * rand() : MIN_SPEED + SPEED_RANGE * rand();
    const delay = delays ? delays[i] : MAX_DELAY * rand();
    return {
      x0: p.x,
      y0: p.y,
      dx: ux / n,
      dy: uy / n,
      speed: speed * width,
      delay,
      size: ((minSize + (maxSize - minSize) * rand()) * height) / 720,
      phase: rand(),
      rise: RISE * width,
      tier,
      turn: (rand() * 2 - 1) * MAX_TURN,
      flaps: MIN_FLAPS + FLAPS_RANGE * rand(),
    };
  });
}

// Takeoff ease: the speed grows from 0.5x to 1.5x over the flight, so the distance covered is 0.5 local + 0.5 local^2.
const covered = (local: number) => 0.5 * local + 0.5 * local * local;
const pace = (local: number) => 0.5 + local;

export function crowFrame(crow: Crow, s: number, reverse: boolean): CrowFrame | null {
  const local = (s - crow.delay) / SPAN;
  if (local <= 0 || local >= 1) return null;
  const u = covered(local);
  // The direction turns by `turn` over the whole distance: a circular arc of radius speed / turn.
  const a0 = Math.atan2(crow.dy, crow.dx);
  const a = a0 + crow.turn * u;
  const ox = Math.abs(crow.turn) < 1e-6 ? crow.dx * u : (Math.sin(a) - Math.sin(a0)) / crow.turn;
  const oy = Math.abs(crow.turn) < 1e-6 ? crow.dy * u : (Math.cos(a0) - Math.cos(a)) / crow.turn;
  const vx = Math.cos(a) * crow.speed * pace(local);
  const vy = Math.sin(a) * crow.speed * pace(local) - 2 * crow.rise * local;
  const hero = crow.tier === "hero";
  const cycle = crow.phase + local * crow.flaps;
  return {
    x: crow.x0 + crow.speed * ox,
    y: crow.y0 + crow.speed * oy - crow.rise * local * local,
    size: crow.size * (hero ? 0.5 + 1.3 * local : 0.6 + 0.6 * local),
    // A hero stays upright at heading 0, facing the camera or showing its back.
    heading: hero ? 0 : Math.atan2(vy, vx) + (reverse ? Math.PI : 0),
    alpha: Math.min(1, local / FADE_IN, (1 - local) / FADE_OUT),
    frame: hero
      ? local >= GLIDE_FROM
        ? reverse ? BACK_GLIDE : GLIDE_FRAME
        : (reverse ? BACK_FIRST : FRONT_FIRST) + (Math.floor(cycle * FRONT_FRAMES) % FRONT_FRAMES)
      : Math.floor(cycle * TOP_FRAMES) % TOP_FRAMES,
    // Played backward the same arc turns the other way, so the bank flips. The bank is drawn for the
    // top view only: a hero facing the camera does not bank.
    roll: hero ? 0 : ROLL_PER_TURN * crow.turn * (reverse ? -1 : 1),
  };
}

const SPAWN_WINDOW = 0.1;
const TRAIL_STEP = 0.004;
const TRAIL_ALPHA = [0.5, 0.25];

// Crows spawned late would appear mid-flight all at once: only spawn at the start of a phase.
export function canSpawnCrows(s: number, reverse: boolean): boolean {
  return reverse ? s >= 1 - SPAWN_WINDOW : s <= SPAWN_WINDOW;
}

// Motion blur: fading copies where the crow was a moment ago, oldest first, then the crow.
// Heroes fly slowly at the camera: no copies.
export function crowTrail(crow: Crow, s: number, reverse: boolean, trail = crow.tier !== "hero"): CrowFrame[] {
  if (!trail) {
    const f = crowFrame(crow, s, reverse);
    return f ? [f] : [];
  }
  const frames: CrowFrame[] = [];
  for (let i = TRAIL_ALPHA.length; i >= 1; i--) {
    const f = crowFrame(crow, reverse ? s + i * TRAIL_STEP : s - i * TRAIL_STEP, reverse);
    if (f) frames.push({ ...f, alpha: f.alpha * TRAIL_ALPHA[i - 1] });
  }
  const f = crowFrame(crow, s, reverse);
  if (f) frames.push(f);
  return f ? frames : [];
}
