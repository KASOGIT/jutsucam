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
const SIZE_RANGE_720 = 8;
// Atlas cells after the 12 crow frames (8 top view, 4 front view).
const FIRST_CELL = 12;

// Feathers are born with the first crows' delays, as ms since VANISH began.
export function featherBirths(delays: number[]): number[] {
  return delays.slice(0, FEATHER_COUNT).map((d) => d * VANISH_MS);
}

export function spawnFeathers(points: { x: number; y: number }[], birthsMs: number[], width: number, height: number, rand: () => number): Feather[] {
  const k = height / 720;
  return points.map((p, i) => ({
    x0: p.x * width,
    y0: p.y * height,
    birthMs: birthsMs[i],
    fall: (MIN_FALL_720 + FALL_RANGE_720 * rand()) * k,
    sway: (MIN_SWAY_720 + SWAY_RANGE_720 * rand()) * k,
    swayPhase: rand() * Math.PI * 2,
    spin: (rand() * 2 - 1) * MAX_SPIN,
    angle0: rand() * Math.PI * 2,
    size: (MIN_SIZE_720 + SIZE_RANGE_720 * rand()) * k,
    variant: rand() < 0.5 ? 0 : 1,
    pop: 0,
    flip0: 0,
    flipRate: 0,
  }));
}

// Falls at a steady speed, swaying side to side and tumbling, and fades out over the last 40% of its fall.
export function featherFrame(f: Feather, sinceVanishMs: number): CrowFrame | null {
  const age = sinceVanishMs - f.birthMs;
  if (age <= 0 || age >= LIFE_MS) return null;
  const a = age / 1000;
  return {
    // The swing starts from the birth point.
    x: f.x0 + f.sway * (Math.sin(f.swayPhase + a * SWAY_RATE) - Math.sin(f.swayPhase)),
    y: f.y0 + f.fall * a,
    size: f.size,
    heading: f.angle0 + f.spin * a,
    alpha: Math.min(1, (1 - age / LIFE_MS) / FADE_OUT),
    frame: FIRST_CELL + f.variant,
    roll: 0,
  };
}
