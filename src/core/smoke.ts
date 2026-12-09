import type { CrowFrame } from "./crows";

export type PuffParticle = { x0: number; y0: number; vx: number; vy: number; size: number; spin: number };
export const SMOKE_FRAME = 0;
export const PUFF_MS = 0;

export function spawnPuff(_cx: number, _cy: number, _radius: number, _rand: () => number): PuffParticle[] {
  return [];
}

export function puffFrame(_p: PuffParticle, _ageMs: number): CrowFrame | null {
  return null;
}
