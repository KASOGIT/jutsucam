// G3 stage 3 parameters: bloom sizes, grain strength, the black and white levels synthetic layers take.
export type Size = { width: number; height: number };
export type Levels = { black: number; white: number };

export const GRAIN_SD = 2 / 255;
export const BLOOM_STRENGTH = 1;
export const IDENTITY_LEVELS: Levels = { black: 0, white: 1 };

export function emissiveSize(width: number, height: number): Size {
  return { width: 0, height: 0 };
}

export function bloomLevels(width: number, height: number): Size[] {
  return [];
}

export function grainAmplitude(sd: number): number {
  return 0;
}

export function levels(rgba: Uint8ClampedArray): Levels {
  return IDENTITY_LEVELS;
}

export function smoothLevels(prev: Levels, next: Levels): Levels {
  return prev;
}
