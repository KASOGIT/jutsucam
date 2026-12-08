export const GLOW_SCALE = 0;

export type GlowSpot = { x: number; y: number; radius: number; alpha: number };

export function irisGlow(_landmarks: { x: number; y: number }[], _width: number, _height: number, _glow: number): GlowSpot[] {
  return [{ x: 0, y: 0, radius: 0, alpha: 0 }];
}

export function createFpsCounter() {
  return { tick: (_tMs: number) => 0 };
}
