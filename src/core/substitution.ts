import type { Box } from "./clones";
import { PUFF_MS, type PuffParticle } from "./smoke";
import type { VanishState } from "./vanishStateMachine";

export type SubstitutionStep = { segmenter: boolean; hidden: boolean; puffMs: number | null };
export type LogRect = { x: number; y: number; w: number; h: number };
export type LogPose = { dy: number; angle: number };

// The cut, when the smoke is densest (its fade-in ends at 56 ms).
const SWAP_MS = 60;
const LOG_HEIGHT = 0.7;
const LOG_ASPECT = 0.45;
const NO_BOX_HEIGHT = 0.5;
const DROP_START_MS = 300;
export const LAND_MS = 550;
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

// The GL log's shading (ambient and diffuse shares of the room light) and its contact shadow (darkest
// alpha, half axes as shares of the log width).
export const LOG_LIGHT = { ambient: 0.45, diffuse: 0.7, shadow: 0.5, shadowRx: 0.8, shadowRy: 0.14 };
export type LogLight = { tint: [number, number, number]; level: number; key: number };

const SQUASH_MS = 150;
const LIFT_MS = 450;
const LIFT_UP = 0.15;
const LIFT_TILT = -8;
const SHADOW_FADE = 0.7;
const SHADOW_SHRINK = 0.4;
// Rec. 709 luminance.
const LUMA = [0.2126, 0.7152, 0.0722];

// The log squashes as it lands and springs back over the bounce, about its base centre.
export function logSquash(tMs: number): { sx: number; sy: number } {
  if (tMs < LAND_MS || tMs >= LAND_MS + SQUASH_MS) return { sx: 1, sy: 1 };
  const k = 1 - (tMs - LAND_MS) / SQUASH_MS;
  return { sx: 1 + 0.06 * k, sy: 1 - 0.12 * k };
}

// On the return the log hops up into the smoke, tilting and fading out. tMs from the start of REAPPEAR.
export function logLift(tMs: number): { dy: number; angle: number; alpha: number } | null {
  if (tMs < 0 || tMs >= LIFT_MS) return null;
  const u = tMs / LIFT_MS;
  return { dy: -LIFT_UP * (1 - (1 - u) ** 2), angle: LIFT_TILT * u, alpha: 1 - u };
}

// The contact shadow under a log lifted by dy (share of its height): lighter and smaller as it rises.
export function logShadow(dy: number): { alpha: number; scale: number } {
  const lift = Math.min(1, Math.max(0, -dy / DROP_FROM));
  return { alpha: LOG_LIGHT.shadow * (1 - SHADOW_FADE * lift), scale: 1 - SHADOW_SHRINK * lift };
}

// The room's light on the log, read from the plate (RGBA at pw x ph) in a band of the log's size on each
// side (rect in 0 to 1): the tint of its colour, its level, and the key, from -1 (lit from the left) to 1.
export function logLight(pixels: Uint8ClampedArray, pw: number, ph: number, rect: LogRect): LogLight {
  const band = (x0: number, x1: number) => {
    const sum = [0, 0, 0];
    let n = 0;
    for (let y = 0; y < ph; y++) {
      const cy = (y + 0.5) / ph;
      if (cy < rect.y || cy >= rect.y + rect.h) continue;
      for (let x = 0; x < pw; x++) {
        const cx = (x + 0.5) / pw;
        if (cx < x0 || cx >= x1) continue;
        const i = (y * pw + x) * 4;
        for (let c = 0; c < 3; c++) sum[c] += pixels[i + c] / 255;
        n++;
      }
    }
    return n ? { mean: sum.map((v) => v / n), n } : null;
  };
  const neutral: LogLight = { tint: [1, 1, 1], level: 1, key: 0 };
  const left = band(rect.x - rect.w, rect.x);
  const right = band(rect.x + rect.w, rect.x + 2 * rect.w);
  const l = left ?? right;
  const r = right ?? left;
  if (!l || !r) return neutral;
  const luma = (c: number[]) => c[0] * LUMA[0] + c[1] * LUMA[1] + c[2] * LUMA[2];
  const mean = [0, 1, 2].map((c) => (l.mean[c] * l.n + r.mean[c] * r.n) / (l.n + r.n));
  const lum = luma(mean);
  const [lumL, lumR] = [luma(l.mean), luma(r.mean)];
  const key = lumL + lumR > 0 ? (lumR - lumL) / (lumR + lumL) : 0;
  const level = Math.min(1.2, Math.max(0.5, 2 * lum));
  if (lum <= 0) return { ...neutral, level, key };
  const tint = mean.map((c) => Math.min(1.5, Math.max(0, 1 + 0.5 * (c / lum - 1)))) as [number, number, number];
  return { tint, level, key };
}

// Dust kicked out along the floor as the log lands: 6 puffs to the left, then 6 to the right, flattened.
export function landingDust(rect: LogRect, rand: () => number): PuffParticle[] {
  const cx = rect.x + rect.w / 2;
  const base = rect.y + rect.h;
  return Array.from({ length: 12 }, (_, i) => {
    const s = i < 6 ? -1 : 1;
    return {
      x0: cx + 0.3 * s * rect.w,
      y0: base,
      vx: s * rect.w * (0.8 + 0.8 * rand()),
      vy: -rect.w * (0.1 + 0.2 * rand()),
      size: rect.w * (0.3 + 0.2 * rand()),
      spin: 2 * (rand() - 0.5),
      heading: 2 * Math.PI * rand(),
      roll: 1,
    };
  });
}
