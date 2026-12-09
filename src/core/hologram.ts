import { mulberry32 } from "./random";
import { CHARGE_MS, type VanishState } from "./vanishStateMachine";

export type HologramStep = { level: number; segmenter: boolean; face: boolean };
export type Offset = { x: number; y: number };

// The projection forms over the charge, holds until a gesture ends it, and cuts out early in REAPPEAR.
export const FADE_OUT_MS = 300;
const BAND_PERIOD_MS = 2000;
// How far, in mask pixels, a spike of the edge can reach out from the person.
const MAX_SPIKE = 4;

const ramp = (elapsed: number, duration: number) => Math.min(1, Math.max(0, elapsed / duration));

export function createHologramController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): HologramStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const elapsed = tMs - enteredMs;
      const level =
        state === "IDLE" ? 0 : state === "CHARGING" ? ramp(elapsed, CHARGE_MS) : state === "REAPPEAR" ? 1 - ramp(elapsed, FADE_OUT_MS) : 1;
      const on = state === "CHARGING" || level > 0;
      return { level, segmenter: on, face: on };
    },
  };
}

// Sideways shifts of the horizontal strips the hologram is drawn in: most strips still, a few glitching.
export function jitterOffsets(seed: number, strips: number, max: number): number[] {
  const rand = mulberry32(seed);
  return Array.from({ length: strips }, () => {
    const glitch = rand() < 0.3;
    const shift = (rand() * 2 - 1) * max;
    return glitch ? shift : 0;
  });
}

// Where the green and purple copies of the edge sit, so the outline splits into colors.
export function rimOffsets(seed: number, max: number): { green: Offset; purple: Offset } {
  const rand = mulberry32(seed);
  return {
    green: { x: max * (0.5 + 0.5 * rand()), y: (rand() - 0.5) * max },
    purple: { x: -max * (0.5 + 0.5 * rand()), y: (rand() - 0.5) * max },
  };
}

// Where the rainbow bands are in their scroll, from 0 to just under 1.
export const bandPhase = (tMs: number): number => (tMs % BAND_PERIOD_MS) / BAND_PERIOD_MS;

function hash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// The glowing outline, 0 to 1 per mask pixel: a line on the person's edge, and spikes of uneven length
// reaching out from it (each 2x2 cell picks its reach from the seed), so the outline reads as jagged.
export function edgeBand(mask: Float32Array, w: number, h: number, seed: number, out?: Float32Array): Float32Array {
  const band = out && out.length === mask.length ? out : new Float32Array(mask.length);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] >= 0.5;
  // The frame's border is not the person's outline: past it, a pixel counts as its nearest one inside.
  const insideClamped = (x: number, y: number) => inside(Math.min(w - 1, Math.max(0, x)), Math.min(h - 1, Math.max(0, y)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (inside(x, y)) {
        band[i] = insideClamped(x - 1, y) && insideClamped(x + 1, y) && insideClamped(x, y - 1) && insideClamped(x, y + 1) ? 0 : 1;
        continue;
      }
      const reach = 1 + Math.floor(hash(x >> 1, y >> 1, seed) * MAX_SPIKE);
      let d = 1;
      while (d <= reach && !inside(x - d, y) && !inside(x + d, y) && !inside(x, y - d) && !inside(x, y + d)) d++;
      band[i] = d <= reach ? 1 - (d - 1) / reach : 0;
    }
  }
  return band;
}
