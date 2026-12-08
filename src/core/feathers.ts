import type { CrowFrame } from "./crows";

export type Feather = { x0: number; y0: number; birthMs: number; fall: number; sway: number; swayPhase: number; spin: number; angle0: number; size: number; variant: number };

export const FEATHER_COUNT = 300;

export function spawnFeathers(_points: { x: number; y: number }[], _birthsMs: number[], _width: number, _height: number, _rand: () => number): Feather[] {
  return [];
}

export function featherFrame(_f: Feather, _sinceVanishMs: number): CrowFrame | null {
  return null;
}
