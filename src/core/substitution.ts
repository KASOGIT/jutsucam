import type { Box } from "./clones";
import { PUFF_MS, type PuffParticle } from "./smoke";
import type { VanishState } from "./vanishStateMachine";

export type SubstitutionStep = { segmenter: boolean; hidden: boolean; puffMs: number | null };
export type LogRect = { x: number; y: number; w: number; h: number };
export type LogPose = { dy: number; angle: number };

const SWAP_MS = 150;
const LOG_HEIGHT = 0.7;
const LOG_ASPECT = 0.45;
const NO_BOX_HEIGHT = 0.5;
const DROP_START_MS = 300;
const LAND_MS = 550;
const REST_MS = 700;
const DROP_FROM = 0.6;
const DROP_TILT = 12;
const BOUNCE_UP = 0.08;
const BOUNCE_TILT = -3;

// The segmenter runs only while charging: the person box it leaves sizes the log and the puffs.
export function createSubstitutionController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): SubstitutionStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const elapsed = tMs - enteredMs;
      const puffMs = elapsed < PUFF_MS ? elapsed : null;
      switch (state) {
        case "IDLE":
          return { segmenter: false, hidden: false, puffMs: null };
        case "CHARGING":
          return { segmenter: true, hidden: false, puffMs: null };
        case "VANISH":
          return { segmenter: false, hidden: elapsed >= SWAP_MS, puffMs };
        case "VANISHED":
          return { segmenter: false, hidden: true, puffMs: null };
        case "REAPPEAR":
          return { segmenter: false, hidden: elapsed < SWAP_MS, puffMs };
      }
    },
  };
}

export function logLayout(box: Box | null, width: number, height: number): LogRect {
  if (!box) {
    const h = NO_BOX_HEIGHT * height;
    const w = LOG_ASPECT * h;
    return { x: width / 2 - w / 2, y: height - h, w, h };
  }
  const h = LOG_HEIGHT * (box.y1 - box.y0) * height;
  const w = LOG_ASPECT * h;
  const cx = ((box.x0 + box.x1) / 2) * width;
  return { x: cx - w / 2, y: box.y1 * height - h, w, h };
}

// Pose of the log from the start of the vanish: it falls in tilted, lands, bounces once. dy is a share
// of the log height (negative is up), angle in degrees.
export function logDrop(tMs: number): LogPose | null {
  if (tMs < DROP_START_MS) return null;
  if (tMs < LAND_MS) {
    const u = (tMs - DROP_START_MS) / (LAND_MS - DROP_START_MS);
    const left = 1 - u * u;
    return { dy: -DROP_FROM * left, angle: DROP_TILT * left };
  }
  if (tMs < REST_MS) {
    const u = (tMs - LAND_MS) / (REST_MS - LAND_MS);
    const k = 4 * u * (1 - u);
    return { dy: -BOUNCE_UP * k, angle: BOUNCE_TILT * k };
  }
  return { dy: 0, angle: 0 };
}

export const LOG_LIGHT = {} as Record<string, number>;
export type LogLight = { tint: [number, number, number]; level: number; key: number };

export function logSquash(_tMs: number): { sx: number; sy: number } {
  return { sx: 1, sy: 1 };
}

export function logLift(_tMs: number): { dy: number; angle: number; alpha: number } | null {
  return null;
}

export function logShadow(_dy: number): { alpha: number; scale: number } {
  return { alpha: 0, scale: 0 };
}

export function logLight(_pixels: Uint8ClampedArray, _pw: number, _ph: number, _rect: LogRect): LogLight {
  return { tint: [0, 0, 0], level: 0, key: 0 };
}

export function landingDust(_rect: LogRect, _rand: () => number): PuffParticle[] {
  return [];
}
