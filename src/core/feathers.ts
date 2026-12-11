import type { CrowFrame } from "./crows";
import { VANISH_MS } from "./vanishStateMachine";

// A black feather in pixels, y down, falling from where the dissolve front broke the body.
export type Feather = { x0: number; y0: number; birthMs: number; fall: number; sway: number; swayPhase: number; spin: number; angle0: number; size: number; variant: number; pop: number; flip0: number; flipRate: number };

export const FEATHER_COUNT = 300;
const LIFE_MS = 2500;
const FADE_OUT = 0.4;
const MIN_FALL_720 = 60;
const FALL_RANGE_720 = 60;
const MIN_SWAY_720 = 8;
const SWAY_RANGE_720 = 16;
const SWAY_RATE = 4;
const MAX_SPIN = 4;
const MIN_SIZE_720 = 10;
// Drag: a feather reaches its fall speed and loses its outward pop with this time constant, in s.
const DRAG_S = 0.35;
const MIN_POP_720 = 40;
const POP_RANGE_720 = 60;
const MIN_FLIP = 3;
const FLIP_RANGE = 4;
// Every sixth feather is a large one, falling slower and swaying more.
const LARGE_EVERY = 6;
const LARGE_MIN_720 = 26;
const LARGE_RANGE_720 = 12;
const LARGE_FALL = 0.6;
const LARGE_SWAY = 1.5;
const SIZE_RANGE_720 = 8;
// Atlas cells after the 12 crow frames (8 top view, 4 front view).
const FIRST_CELL = 12;

// Feathers are born with the first crows' delays, as ms since VANISH began.
export function featherBirths(delays: number[]): number[] {
  return delays.slice(0, FEATHER_COUNT).map((d) => d * VANISH_MS);
}

export function spawnFeathers(points: { x: number; y: number }[], birthsMs: number[], width: number, height: number, rand: () => number): Feather[] {
  const k = height / 720;
  const signed = (min: number, range: number) => (rand() < 0.5 ? -1 : 1) * (min + range * rand());
  return points.map((p, i) => {
    const large = i % LARGE_EVERY === LARGE_EVERY - 1;
    const fall = (MIN_FALL_720 + FALL_RANGE_720 * rand()) * k * (large ? LARGE_FALL : 1);
    const sway = (MIN_SWAY_720 + SWAY_RANGE_720 * rand()) * k * (large ? LARGE_SWAY : 1);
    const swayPhase = rand() * Math.PI * 2;
    const spin = (rand() * 2 - 1) * MAX_SPIN;
    const angle0 = rand() * Math.PI * 2;
    const size = (large ? LARGE_MIN_720 + LARGE_RANGE_720 * rand() : MIN_SIZE_720 + SIZE_RANGE_720 * rand()) * k;
    const variant = rand() < 0.5 ? 0 : 1;
    const pop = signed(MIN_POP_720, POP_RANGE_720) * k;
    const flip0 = rand() * Math.PI * 2;
    const flipRate = signed(MIN_FLIP, FLIP_RANGE);
    return { x0: p.x * width, y0: p.y * height, birthMs: birthsMs[i], fall, sway, swayPhase, spin, angle0, size, variant, pop, flip0, flipRate };
  });
}

// Speeds up to its fall speed against drag while its outward pop dies away, sways, tumbles and flips
// (the sprite squashes its width by cos(roll)), and fades out over the last 40% of its fall.
export function featherFrame(f: Feather, sinceVanishMs: number): CrowFrame | null {
  const age = sinceVanishMs - f.birthMs;
  if (age <= 0 || age >= LIFE_MS) return null;
  const a = age / 1000;
  const drift = DRAG_S * (1 - Math.exp(-a / DRAG_S));
  return {
    // The swing starts from the birth point.
    x: f.x0 + f.pop * drift + f.sway * (Math.sin(f.swayPhase + a * SWAY_RATE) - Math.sin(f.swayPhase)),
    y: f.y0 + f.fall * (a - drift),
    size: f.size,
    heading: f.angle0 + f.spin * a,
    alpha: Math.min(1, (1 - age / LIFE_MS) / FADE_OUT),
    frame: FIRST_CELL + f.variant,
    roll: f.flip0 + f.flipRate * a,
  };
}
