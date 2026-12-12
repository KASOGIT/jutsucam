import type { Rect } from "./clones";

// Charm mode for the shadow clones: pink clones, cloud wisps across them, hearts popping around them.
export type CloudBand = { x: number; y: number; width: number; puffR: number };
export type Heart = { x: number; y: number; size: number; born: number; phase: number; tilt: number; back: boolean };
export type HeartFrame = { x: number; y: number; size: number; alpha: number; tilt: number; turn: number; burst: number };

export const HEART_MS = 1200;
export const CHARM_PINK = { r: 255, g: 120, b: 190 };

// Below the chin (about 51 % of a seated person's box), so the face stays clear.
const BAND_AT = [0.6, 0.76, 0.92];
const BAND_WIDTH = 1.3;
const PUFF_R = 0.055;
const DRIFT = 0.06;
const POP_MS = 150;
const SETTLE_MS = 300;
const POP_SCALE = 1.2;
const FADE_FROM = 0.7;
const RISE = 3;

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

// Anywhere across 1.6 clone widths, in the top half of the clone.
export const spawnHeart = (rect: Rect, born: number, rand: () => number): Heart => ({
  x: rect.cx + (rand() - 0.5) * 1.6 * rect.w,
  y: rect.cy - rect.h / 2 + rand() * 0.5 * rect.h,
  size: rect.w * (0.15 + 0.15 * rand()),
  born,
  phase: 0,
  tilt: 0,
  back: false,
});

export function heartFrame(heart: Heart, tMs: number): HeartFrame | null {
  const age = tMs - heart.born;
  if (age < 0 || age >= HEART_MS) return null;
  const u = age / HEART_MS;
  const scale =
    age < POP_MS ? (POP_SCALE * age) / POP_MS : age < SETTLE_MS ? POP_SCALE - ((POP_SCALE - 1) * (age - POP_MS)) / (SETTLE_MS - POP_MS) : 1;
  return {
    x: heart.x,
    y: heart.y - RISE * heart.size * u,
    size: heart.size * scale,
    alpha: u < FADE_FROM ? 1 : (1 - u) / (1 - FADE_FROM),
    tilt: 0,
    turn: 0,
    burst: 0,
  };
}

export const charmGrade = (rgb: [number, number, number]): [number, number, number] => rgb;
export const cloudCover = (_u: number, _v: number): number => 0;
