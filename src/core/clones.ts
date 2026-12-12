import type { JutsuId } from "./settings";
import { PUFF_MS } from "./smoke";
import { CHARGE_MS, type VanishState } from "./vanishStateMachine";

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type CloneTransform = { dx: number; dy: number; scale: number; anchorX: number; anchorY: number };
export type Rect = { cx: number; cy: number; w: number; h: number };
// Where a clone of the person's box is drawn, in pixels: the box centre moved by the clone's transform.
export function cloneRect(box: Box, c: CloneTransform, width: number, height: number): Rect {
  const cx = ((box.x0 + box.x1) / 2) * width;
  const cy = ((box.y0 + box.y1) / 2) * height;
  return {
    cx: c.anchorX + c.dx - (c.anchorX - cx) * c.scale,
    cy: c.anchorY + c.dy - (c.anchorY - cy) * c.scale,
    w: (box.x1 - box.x0) * width * c.scale,
    h: (box.y1 - box.y0) * height * c.scale,
  };
}
export type CloneStep = { segmenter: boolean; alpha: number; pop: number; chakra: number; puffMs: number | null };

const SWAP_MS = 150;
const CHAKRA_FADE_MS = 300;
const SCALE = 0.85;
const SPREAD = 1.2;
const DROP = 0.04;
// Share of a clone's width allowed off-frame.
const OFF_FRAME = 0.2;

// A jutsu switched in the popup mid-effect waits for IDLE.
export function activeJutsu(latched: JutsuId, state: VanishState, selected: JutsuId): JutsuId {
  return state === "IDLE" ? selected : latched;
}

export type Ready = { plate: boolean; segmenter: boolean; hands: boolean; face: boolean };

export function canStart(jutsu: JutsuId, ready: Ready): boolean {
  switch (jutsu) {
    case "crowVanish":
    case "substitution":
      return ready.plate;
    case "shadowClones":
      return ready.segmenter;
    case "lightningBlade":
      return ready.hands;
    case "fireball":
      return ready.face;
    case "hologram":
      return ready.segmenter && ready.face;
    case "dustCube":
      return ready.hands && ready.plate;
    case "vortexVanish":
      return ready.segmenter && ready.face && ready.plate;
    case "reaperSeal":
      return ready.segmenter && ready.plate;
  }
}

export function createCloneController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): CloneStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const elapsed = tMs - enteredMs;
      const puffMs = elapsed < PUFF_MS ? elapsed : null;
      switch (state) {
        case "IDLE":
          return { segmenter: false, alpha: 0, pop: 1, chakra: 0, puffMs: null };
        case "CHARGING":
          return { segmenter: true, alpha: 0, pop: 1, chakra: Math.min(1, elapsed / CHARGE_MS), puffMs: null };
        case "VANISH":
          return { segmenter: true, alpha: elapsed < SWAP_MS ? 0 : 1, pop: 1, chakra: Math.max(0, 1 - elapsed / CHAKRA_FADE_MS), puffMs };
        case "VANISHED":
          return { segmenter: true, alpha: 1, pop: 1, chakra: 0, puffMs: null };
        case "REAPPEAR": {
          const shown = elapsed < SWAP_MS;
          return { segmenter: shown, alpha: shown ? 1 : 0, pop: 1, chakra: 0, puffMs };
        }
      }
    },
  };
}

export function personBox(mask: Float32Array, width: number, height: number): Box | null {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (mask[y * width + x] < 0.5) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;
  return { x0: x0 / width, y0: y0 / height, x1: (x1 + 1) / width, y1: (y1 + 1) / height };
}

export function cloneLayout(box: Box, width: number, height: number): CloneTransform[] {
  const bw = (box.x1 - box.x0) * width;
  const cx = ((box.x0 + box.x1) / 2) * width;
  const cw = SCALE * bw;
  const keep = (0.5 - OFF_FRAME) * cw;
  const spread = SPREAD * bw;
  const left = Math.min(spread, cx - keep);
  const right = Math.min(spread, width - cx - keep);
  const at = (dx: number): CloneTransform => ({ dx, dy: DROP * height, scale: SCALE, anchorX: cx, anchorY: height });
  return [at(-left), at(right)];
}

export function pickDelayed(stamps: number[], nowMs: number, delayMs: number): number | null {
  const target = nowMs - delayMs;
  let best: number | null = null;
  let oldest: number | null = null;
  for (let i = 0; i < stamps.length; i++) {
    const s = stamps[i];
    if (Number.isNaN(s)) continue;
    if (oldest === null || s < stamps[oldest]) oldest = i;
    if (s <= target && (best === null || s > stamps[best])) best = i;
  }
  return best ?? oldest;
}

export function cutoutAlpha(mask: Float32Array, out?: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  const rgba = out && out.length === mask.length * 4 ? out : new Uint8ClampedArray(mask.length * 4);
  for (let i = 0; i < mask.length; i++) {
    rgba[i * 4] = 0;
    rgba[i * 4 + 1] = 0;
    rgba[i * 4 + 2] = 0;
    rgba[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (mask[i] - 0.3) / 0.4)) * 255);
  }
  return rgba;
}

export type CloneTone = { gain: [number, number, number]; contrast: number };
export const CLONE_TONE: CloneTone[] = [];
export const CLONE_SHADOW = { alpha: 0, lod: 0 };
export function revealAlpha(_d: number, _n: number, _reveal: number): number {
  return -1;
}
export function toneClone(_rgb: [number, number, number], _tone: CloneTone): [number, number, number] {
  return [0, 0, 0];
}
export function cloneShadow(_dx: number, _width: number, _height: number): { x: number; y: number } {
  return { x: 0, y: 0 };
}
export function followLayout(_prev: CloneTransform[] | null, target: CloneTransform[], _dtMs: number): CloneTransform[] {
  return target.map((t) => ({ ...t, dx: NaN }));
}
