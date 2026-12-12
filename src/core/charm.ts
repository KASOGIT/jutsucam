import type { Box, Rect } from "./clones";

// Charm mode for the shadow clones: rose-lit clones standing in clouds, hearts popping around them.
// CloudBand is the 2D fallback's cloud; the shader's is cloudCover.
export type CloudBand = { x: number; y: number; width: number; puffR: number };
export type Heart = { x: number; y: number; size: number; born: number; phase: number; back: boolean };
export type HeartFrame = { x: number; y: number; size: number; alpha: number; tilt: number; turn: number; burst: number };

export const HEART_MS = 1800;
export const CHARM_PINK = { r: 255, g: 120, b: 190 };

// Below the chin (about 51 % of a seated person's box), so the face stays clear.
const BAND_AT = [0.6, 0.76, 0.92];
const BAND_WIDTH = 1.3;
const PUFF_R = 0.055;
const DRIFT = 0.06;
const POP_MS = 150;
const SETTLE_MS = 300;
const POP_SCALE = 1.2;
const RISE = 3;
const BURST_MS = 300;
const BURST_SWELL = 0.3;
const SWAY = 0.3;
const TURN = 0.6;
const TILT = 0.15;
const BACK_SHARE = 0.4;
const BACK_SIZE = 0.75;

const smoothstep = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

// The clones' rose light, shared with the clones shader: a ramp on the pixel's luma (plum, rose, cream)
// mixed with the pixel, so blacks stay dark and highlights light where a flat tint would film them over.
export const CHARM_GRADE = { dark: [0.1, 0.02, 0.08], mid: [0.9, 0.48, 0.62], light: [1, 0.94, 0.95], mix: 0.6 };
export function charmGrade(rgb: [number, number, number]): [number, number, number] {
  const { dark, mid, light, mix } = CHARM_GRADE;
  const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  const k = luma < 0.5 ? luma * 2 : luma * 2 - 1;
  const [from, to] = luma < 0.5 ? [dark, mid] : [mid, light];
  return rgb.map((c, i) => c + (from[i] + (to[i] - from[i]) * k - c) * mix) as [number, number, number];
}

// The person's box for the clouds and hearts: its top never above the head's at the cast, or a raised hand
// would lift the clouds over the clones' faces.
export const charmBox = (box: Box, castTop: number | null): Box => ({ ...box, y0: Math.max(box.y0, castTop ?? box.y0) });

// How much cloud stands at a point of a clone, shared with the clouds shader: u from its centre in clone
// widths, v the share of its height from the top. Nothing above the chin, full at the chest, soft sides.
export const CLOUD_COVER = { top: 0.56, full: 0.85, side: 0.55, end: 1.1 };
export const cloudCover = (u: number, v: number): number =>
  smoothstep(CLOUD_COVER.top, CLOUD_COVER.full, v) * (1 - smoothstep(CLOUD_COVER.side, CLOUD_COVER.end, Math.abs(u)));

// Bands drift sideways, each on its own phase, so the clouds look alive without uncovering much.
export function cloudBands(rect: Rect, tMs: number): CloudBand[] {
  if (rect.w <= 0 || rect.h <= 0) return [];
  const top = rect.cy - rect.h / 2;
  return BAND_AT.map((f, i) => ({
    x: rect.cx + Math.sin(tMs / 1500 + i * 2.1) * DRIFT * rect.w,
    y: top + f * rect.h,
    width: BAND_WIDTH * rect.w,
    puffR: PUFF_R * rect.h,
  }));
}

// Anywhere across 1.6 clone widths, in the top half of the clone; some behind the live person, smaller.
export function spawnHeart(rect: Rect, born: number, rand: () => number): Heart {
  const x = rect.cx + (rand() - 0.5) * 1.6 * rect.w;
  const y = rect.cy - rect.h / 2 + rand() * 0.5 * rect.h;
  const size = rect.w * (0.11 + 0.11 * rand());
  const phase = rand() * Math.PI * 2;
  const back = rand() < BACK_SHARE;
  return { x, y, size: back ? size * BACK_SIZE : size, born, phase, back };
}

// Pops in, rises swaying and turning, then swells and bursts (0 to 1) over its last moments.
export function heartFrame(heart: Heart, tMs: number): HeartFrame | null {
  const age = tMs - heart.born;
  if (age < 0 || age >= HEART_MS) return null;
  const u = age / HEART_MS;
  const burst = Math.max(0, (age - (HEART_MS - BURST_MS)) / BURST_MS);
  const scale =
    age < POP_MS ? (POP_SCALE * age) / POP_MS : age < SETTLE_MS ? POP_SCALE - ((POP_SCALE - 1) * (age - POP_MS)) / (SETTLE_MS - POP_MS) : 1 + BURST_SWELL * burst;
  const swing = Math.sin(u * Math.PI * 2 + heart.phase);
  return {
    x: heart.x + SWAY * heart.size * swing,
    y: heart.y - RISE * heart.size * u,
    size: heart.size * scale,
    alpha: 1 - burst,
    tilt: TILT * swing,
    turn: TURN * Math.sin(u * Math.PI * 3 + heart.phase),
    burst,
  };
}
