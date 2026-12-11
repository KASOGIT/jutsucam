// The body leaves from its outline inward: each pixel gets a time in [0, 1] from how deep inside the
// person it sits, roughened by noise, and the plate covers it once the front passes.

const BACKGROUND = 0.5;
const NOISE = 0.25;
const NOISE_CELL = 8;
// The front crosses the whole body by this point of the phase; crows born late still need flight time.
const FRONT_END = 0.6;
// Width of the soft band at the front, in dissolve time.
const SOFT = 0.1;
const FADE_START = 0.75;
const EDGE_LOW = 0.1;
const EDGE_FULL = 0.5;

// L1 distance in px to the nearest background pixel, in two chamfer passes. Pixels outside the frame
// are not background: a person cut by the bottom edge is not eaten from below.
export function distanceInside(mask: Float32Array, width: number, height: number, out?: Float32Array): Float32Array {
  const d = out && out.length === mask.length ? out : new Float32Array(mask.length);
  for (let i = 0; i < mask.length; i++) d[i] = mask[i] < BACKGROUND ? 0 : Infinity;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x > 0) d[i] = Math.min(d[i], d[i - 1] + 1);
      if (y > 0) d[i] = Math.min(d[i], d[i - width] + 1);
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      if (x < width - 1) d[i] = Math.min(d[i], d[i + 1] + 1);
      if (y < height - 1) d[i] = Math.min(d[i], d[i + width] + 1);
    }
  }
  return d;
}

export function maxDepth(depth: Float32Array): number {
  let max = 1;
  for (const v of depth) if (v > max && v !== Infinity) max = v;
  return max;
}

// Value noise: random values on a coarse grid, bilinearly interpolated, so the front breaks in blobs.
export function noiseField(width: number, height: number, rand: () => number): Float32Array {
  const gw = Math.ceil(width / NOISE_CELL) + 1;
  const gh = Math.ceil(height / NOISE_CELL) + 1;
  const grid = new Float32Array(gw * gh);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const gy = Math.floor(y / NOISE_CELL);
    const fy = (y % NOISE_CELL) / NOISE_CELL;
    for (let x = 0; x < width; x++) {
      const gx = Math.floor(x / NOISE_CELL);
      const fx = (x % NOISE_CELL) / NOISE_CELL;
      const g = gy * gw + gx;
      const top = grid[g] + (grid[g + 1] - grid[g]) * fx;
      const bottom = grid[g + gw] + (grid[g + gw + 1] - grid[g + gw]) * fx;
      out[y * width + x] = top + (bottom - top) * fy;
    }
  }
  return out;
}

// The eye centres in mask px, the mask width to place each pixel, and the frozen eyeReach.
export type EyeFocus = { width: number; points: { x: number; y: number }[]; reach: number };

type Point = { x: number; y: number };

const nearestEye = (i: number, width: number, points: Point[]) => {
  const x = i % width;
  const y = Math.floor(i / width);
  let nearest = Infinity;
  for (const p of points) nearest = Math.min(nearest, (x - p.x) ** 2 + (y - p.y) ** 2);
  return Math.sqrt(nearest);
};

// How far the body reaches from the eyes: the farthest person pixel leaves first.
export function eyeReach(depth: Float32Array, width: number, points: Point[]): number {
  let reach = 1;
  if (!points.length) return reach;
  for (let i = 0; i < depth.length; i++) if (depth[i] > 0) reach = Math.max(reach, nearestEye(i, width, points));
  return reach;
}

export function dissolveTimes(
  depth: Float32Array,
  scale: number,
  noise: Float32Array,
  eyes?: EyeFocus,
  out?: Float32Array,
): Float32Array {
  const t = out && out.length === depth.length ? out : new Float32Array(depth.length);
  if (!eyes?.points.length) {
    for (let i = 0; i < depth.length; i++) t[i] = (1 - NOISE) * Math.min(1, depth[i] / scale) + NOISE * noise[i];
    return t;
  }
  // Body first, then the head, then the eyes: the noise fades out toward the eyes so they go strictly last.
  for (let i = 0; i < depth.length; i++) {
    const base = 1 - Math.min(1, nearestEye(i, eyes.width, eyes.points) / eyes.reach);
    const w = NOISE * (1 - base);
    t[i] = (1 - w) * base + w * noise[i];
  }
  return t;
}

// Black RGBA pixels whose alpha is the confidence, cut by the front at s.
export function dissolveAlpha(
  mask: Float32Array,
  times: Float32Array,
  s: number,
  out?: Uint8ClampedArray<ArrayBuffer>,
): Uint8ClampedArray<ArrayBuffer> {
  const rgba = out && out.length === mask.length * 4 ? out : new Uint8ClampedArray(mask.length * 4);
  const front = (s / FRONT_END) * (1 + SOFT);
  // The plate takes over the whole frame at the end, so no outline of the person is left.
  const whole = Math.min(1, Math.max(0, (s - FADE_START) / (1 - FADE_START)));
  for (let i = 0; i < mask.length; i++) {
    const f = Math.min(1, Math.max(0, (front - times[i]) / SOFT));
    // The soft edge of the mask counts as person from 0.5, or it would leave the live outline showing.
    const cover = Math.min(1, Math.max(0, (mask[i] - EDGE_LOW) / (EDGE_FULL - EDGE_LOW)));
    rgba[i * 4] = 0;
    rgba[i * 4 + 1] = 0;
    rgba[i * 4 + 2] = 0;
    rgba[i * 4 + 3] = Math.round(Math.max(cover * f, whole) * 255);
  }
  return rgba;
}

// The point of the phase where the front is halfway through a pixel of this dissolve time: a crow
// born there takes off as the body breaks apart under it.
export function frontPassS(time: number): number {
  return (FRONT_END * (time + SOFT / 2)) / (1 + SOFT);
}

export function timeAt(times: Float32Array, width: number, height: number, point: Point): number {
  const col = Math.min(width - 1, Math.floor(point.x * width));
  const row = Math.min(height - 1, Math.floor(point.y * height));
  return times[row * width + col];
}

export type DissolveLock = { scale: number; reach: number | null };

// The scale, and the order (by the eyes, or outline inward), lock on the first frame of a phase that
// found the person: a switch mid-phase would re-cover pixels already gone and strand the crows.
export function createDissolveLock() {
  let locked: DissolveLock | null = null;
  return {
    update(depthMax: number, hasEyes: boolean, reachOf: () => number): DissolveLock {
      if (locked) return locked;
      const frame = { scale: depthMax, reach: hasEyes ? reachOf() : null };
      if (depthMax > 1) locked = frame;
      return frame;
    },
    reset() {
      locked = null;
    },
  };
}

// Grows the person mask by one pixel, taking the highest of each 3x3 neighbourhood.
export function dilateMask(mask: Float32Array, width: number, height: number, out?: Float32Array): Float32Array {
  const res = out && out.length === mask.length ? out : new Float32Array(mask.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let m = 0;
      for (let dy = Math.max(0, y - 1); dy <= Math.min(height - 1, y + 1); dy++) {
        for (let dx = Math.max(0, x - 1); dx <= Math.min(width - 1, x + 1); dx++) m = Math.max(m, mask[dy * width + dx]);
      }
      res[y * width + x] = m;
    }
  }
  return res;
}

// Softens the alpha with a 5-tap binomial blur both ways, at mask size, so its pixel steps upscale smooth.
const TAPS = [1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16];
let blurTmp = new Float32Array(0);

export function blurAlpha(rgba: Uint8ClampedArray, width: number, height: number, out?: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  const res = out && out.length === rgba.length ? out : new Uint8ClampedArray(rgba.length);
  const n = width * height;
  if (blurTmp.length < n) blurTmp = new Float32Array(n);
  const tmp = blurTmp;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let a = 0;
      for (let k = -2; k <= 2; k++) a += TAPS[k + 2] * rgba[(row + Math.min(width - 1, Math.max(0, x + k))) * 4 + 3];
      tmp[row + x] = a;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let a = 0;
      for (let k = -2; k <= 2; k++) a += TAPS[k + 2] * tmp[Math.min(height - 1, Math.max(0, y + k)) * width + x];
      const i = (y * width + x) * 4;
      res[i] = 0;
      res[i + 1] = 0;
      res[i + 2] = 0;
      res[i + 3] = Math.round(a);
    }
  }
  return res;
}

// The reveal shader's front, the same as dissolveAlpha's: front in dissolve time, whole the share of
// the frame the plate covers outright.
export const REVEAL = { frontEnd: FRONT_END, soft: SOFT, fadeStart: FADE_START, edgeLow: EDGE_LOW, edgeFull: EDGE_FULL };

export function revealFront(s: number): { front: number; whole: number } {
  return { front: (s / FRONT_END) * (1 + SOFT), whole: Math.min(1, Math.max(0, (s - FADE_START) / (1 - FADE_START))) };
}

// The reveal shader's mask texture, RGBA8 at mask size: time in R, cover in G, opaque.
export function revealBytes(times: Float32Array, mask: Float32Array, out?: Uint8Array): Uint8Array {
  const bytes = out && out.length === times.length * 4 ? out : new Uint8Array(times.length * 4);
  for (let i = 0; i < times.length; i++) {
    const cover = Math.min(1, Math.max(0, (mask[i] - EDGE_LOW) / (EDGE_FULL - EDGE_LOW)));
    bytes[i * 4] = Math.round(times[i] * 255);
    bytes[i * 4 + 1] = Math.round(cover * 255);
    bytes[i * 4 + 2] = 0;
    bytes[i * 4 + 3] = 255;
  }
  return bytes;
}

// Ember colour stops over the ember intensity, rgb 0 to 1.
export const EMBER: [number, [number, number, number]][] = [[0, [0.35, 0.02, 0]], [0.5, [1, 0.35, 0.05]], [1, [1, 0.85, 0.5]]];

// The ember's peak intensity: a glowing seam, not a fire.
export const EMBER_PEAK = 0.55;

// Burning edge: peaks in the middle of the soft band (f, the front fraction, at 0.5), scaled by the cover.
export function emberAt(f: number, cover: number): number {
  if (f <= 0 || f >= 1) return 0;
  return EMBER_PEAK * cover * 4 * f * (1 - f);
}

// The genjutsu: the colour pulled toward its luminance in red, then a vignette; d is the distance to
// the centre over the half diagonal.
export const GENJUTSU = { red: [1.25, 0.18, 0.12] as const, mix: 0.7, vignette: 0.85, inner: 0.35 };

export function genjutsuGrade(rgb: [number, number, number], a: number, d: number): [number, number, number] {
  const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  const t = Math.min(1, Math.max(0, (d - GENJUTSU.inner) / (1 - GENJUTSU.inner)));
  const shade = 1 - GENJUTSU.vignette * a * t * t * (3 - 2 * t);
  return rgb.map((c, i) => (c + (lum * GENJUTSU.red[i] - c) * GENJUTSU.mix * a) * shade) as [number, number, number];
}
