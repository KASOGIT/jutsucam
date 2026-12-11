import type { Point } from "./blade";
import type { Box } from "./clones";
import { CHARGE_MS, type VanishState } from "./vanishStateMachine";

export type Spot = { x: number; y: number; size: number };
export type HologramStep = { level: number; segmenter: boolean; face: boolean };

// The projection forms over the charge, holds until a gesture ends it, and cuts out early in REAPPEAR.
export const FADE_OUT_MS = 300;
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

// Eases a box toward the new one by a share k per frame, so what is pinned to it holds still.
export function smoothBox(prev: Box | null, next: Box, k: number): Box {
  if (!prev) return next;
  const ease = (a: number, b: number) => a * (1 - k) + b * k;
  return { x0: ease(prev.x0, next.x0), y0: ease(prev.y0, next.y0), x1: ease(prev.x1, next.x1), y1: ease(prev.y1, next.y1) };
}

export function landmarkBox(points: Point[]): Box | null {
  if (!points.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

// Two cloud emblems in pixels, below the chin and sized to the face width: one on the chest to one side,
// one lower on the other.
export function cloudSpots(face: Box, width: number, height: number): Spot[] {
  const fw = (face.x1 - face.x0) * width;
  const cx = ((face.x0 + face.x1) / 2) * width;
  const chin = face.y1 * height;
  return [
    { x: cx + 0.9 * fw, y: chin + 1.1 * fw, size: 0.9 * fw },
    { x: cx - 1.1 * fw, y: chin + 2.4 * fw, size: 0.8 * fw },
  ];
}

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

export const HOLO = {} as {
  dim: number; dimColor: number[]; trace: number; green: number[]; tint: number; colour: number; colourFrom: number;
  scan: number; scanPeriod: number; sweep: number; sweepWidth: number; rim: number; rimReach: number;
};

export function edgeMorph(_tMs: number): { seedA: number; seedB: number; k: number } {
  return { seedA: 0, seedB: 0, k: 0 };
}

export function holoRainbow(_u: number): [number, number, number] {
  return [0, 0, 0];
}

export function holoSweep(_tMs: number): number {
  return 0;
}

export function holoGlitch(_tMs: number, _width: number, _height: number): { y: number; h: number; dx: number } | null {
  return null;
}

export function holoBytes(conf: Float32Array, _bandA: Float32Array, _bandB: Float32Array, out?: Uint8Array): Uint8Array {
  return out ?? new Uint8Array(conf.length * 4);
}
