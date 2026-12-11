// G3 stage 3 parameters: bloom sizes, grain strength, the black and white levels synthetic layers take.
export type Size = { width: number; height: number };
export type Levels = { black: number; white: number };

export const GRAIN_SD = 2 / 255;
// The glow added over the base, tuned in a call.
export const BLOOM_STRENGTH = 1;
export const IDENTITY_LEVELS: Levels = { black: 0, white: 1 };

const half = (n: number) => Math.max(1, Math.ceil(n / 2));

// The emissive canvas: glow sources drawn at half the frame's size.
export function emissiveSize(width: number, height: number): Size {
  return { width: half(width), height: half(height) };
}

// The four dual Kawase targets under the emissive canvas.
export function bloomLevels(width: number, height: number): Size[] {
  const out: Size[] = [];
  let size = { width, height };
  for (let i = 0; i < 4; i++) out.push((size = { width: half(size.width), height: half(size.height) }));
  return out;
}

// Uniform noise in [-a, a] has a standard deviation of a / sqrt 3.
export const grainAmplitude = (sd: number) => sd * Math.sqrt(3);

// The camera's black and white points: the 2nd and 98th luma percentiles, kept inside [0, 0.2] and
// [0.7, 1] so a dark or washed-out room never crushes the synthetic layers.
export function levels(rgba: Uint8ClampedArray): Levels {
  const n = rgba.length / 4;
  if (n === 0) return IDENTITY_LEVELS;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < n; i++) histogram[Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2])]++;
  const tail = 0.02 * n;
  let black = 0;
  for (let count = histogram[0]; count <= tail; count += histogram[++black]);
  let white = 255;
  for (let count = histogram[255]; count <= tail; count += histogram[--white]);
  return { black: Math.min(0.2, black / 255), white: Math.max(0.7, white / 255) };
}

// 10 % of the way a frame: the levels follow the room without flicker.
export function smoothLevels(prev: Levels, next: Levels): Levels {
  return { black: prev.black + 0.1 * (next.black - prev.black), white: prev.white + 0.1 * (next.white - prev.white) };
}
