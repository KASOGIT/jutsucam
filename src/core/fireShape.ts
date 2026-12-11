import type { Anchor } from "./blade";
import type { FireballStep } from "./fireball";

export type Rgb = [number, number, number];
export type FireLight = { x: number; y: number; radius: number; intensity: number };

export const FIRE_FLOATS = 6;
export const FIRE_KIND = { ball: 0, burst: 1, ring: 2, smoke: 3 } as const;
export const FIRE_RAMP: [number, Rgb][] = [];

export function fireColor(_t: number): Rgb {
  return [0, 0, 0];
}

export function fireLight(_ball: Anchor, _alpha: number, _height: number): FireLight {
  return { x: 0, y: 0, radius: 0, intensity: 0 };
}

export function streamBalls(_mouth: Anchor, _ball: Anchor, _n: number): Anchor[] {
  return [];
}

export function shockRing(centre: Anchor, _p: number): Anchor & { alpha: number } {
  return { ...centre, alpha: 0 };
}

export function fireActive(_step: FireballStep): boolean {
  return false;
}
