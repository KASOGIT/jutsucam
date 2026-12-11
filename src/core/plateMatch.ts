export type Gain = [number, number, number];

const BACKGROUND = 0.2;
const MIN_BACKGROUND = 0.05;
const MIN_GAIN = 0.7;
const MAX_GAIN = 1.4;
const EASE = 0.2;

// Eases this frame's person mask with the last one, so the edge stops flickering; a new size starts over.
export function smoothMask(prev: Float32Array | undefined, next: Float32Array, keep: number): Float32Array {
  if (!prev || prev.length !== next.length) return Float32Array.from(next);
  // Only a shrinking edge is eased: a growing one would leave a half-visible strip ahead of a moving person.
  for (let i = 0; i < next.length; i++) prev[i] = Math.max(next[i], keep * prev[i] + (1 - keep) * next[i]);
  return prev;
}

// Per-channel ratio live / plate over the background (confidence < 0.2), clamped to 0.7-1.4; null under 5% background.
export function backgroundGain(frame: Uint8ClampedArray, plate: Uint8ClampedArray, confidence: Float32Array): Gain | null {
  const live = [0, 0, 0];
  const still = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < confidence.length; i++) {
    if (confidence[i] >= BACKGROUND) continue;
    count++;
    for (let c = 0; c < 3; c++) {
      live[c] += frame[i * 4 + c];
      still[c] += plate[i * 4 + c];
    }
  }
  if (count < MIN_BACKGROUND * confidence.length) return null;
  const ratio = (c: number) => (still[c] === 0 ? 1 : Math.min(MAX_GAIN, Math.max(MIN_GAIN, live[c] / still[c])));
  return [ratio(0), ratio(1), ratio(2)];
}

// Eases the plate's gain toward each new measure so the room does not pulse with the camera.
export function createGainTracker() {
  let gain: Gain = [1, 1, 1];
  let fresh = false;
  return {
    update(measure: Gain | null): Gain {
      if (measure) gain = fresh ? ([...measure] as Gain) : (gain.map((g, c) => g + EASE * (measure[c] - g)) as Gain);
      if (measure) fresh = false;
      return gain;
    },
    // A new vanish: the next measure is taken whole, not eased from the light of the last one.
    begin() {
      fresh = true;
    },
    reset() {
      gain = [1, 1, 1];
    },
  };
}

export function applyGain(src: Uint8ClampedArray, gain: Gain, out = new Uint8ClampedArray(src.length)): Uint8ClampedArray {
  for (let i = 0; i < src.length; i += 4) {
    out[i] = Math.round(src[i] * gain[0]);
    out[i + 1] = Math.round(src[i + 1] * gain[1]);
    out[i + 2] = Math.round(src[i + 2] * gain[2]);
    out[i + 3] = src[i + 3];
  }
  return out;
}

export const GRID_COLUMNS = 4;
export const GRID_ROWS = 3;
const GRID_EASE_MS = 150;

// backgroundGain per cell of a 4x3 grid; a cell under 5% background takes the whole-frame gain.
export function backgroundGainGrid(frame: Uint8ClampedArray, plate: Uint8ClampedArray, confidence: Float32Array, width: number, height: number): Gain[] | null {
  const whole = backgroundGain(frame, plate, confidence);
  if (!whole) return null;
  const cells = GRID_COLUMNS * GRID_ROWS;
  const live = new Float64Array(cells * 3);
  const still = new Float64Array(cells * 3);
  const count = new Uint32Array(cells);
  const total = new Uint32Array(cells);
  for (let i = 0; i < confidence.length; i++) {
    const x = i % width;
    const y = Math.floor(i / width);
    const cell = Math.floor((y * GRID_ROWS) / height) * GRID_COLUMNS + Math.floor((x * GRID_COLUMNS) / width);
    total[cell]++;
    if (confidence[i] >= BACKGROUND) continue;
    count[cell]++;
    for (let c = 0; c < 3; c++) {
      live[cell * 3 + c] += frame[i * 4 + c];
      still[cell * 3 + c] += plate[i * 4 + c];
    }
  }
  const grid: Gain[] = [];
  for (let k = 0; k < cells; k++) {
    if (count[k] === 0 || count[k] < MIN_BACKGROUND * total[k]) {
      grid.push([...whole] as Gain);
      continue;
    }
    const ratio = (c: number) => (still[k * 3 + c] === 0 ? 1 : Math.min(MAX_GAIN, Math.max(MIN_GAIN, live[k * 3 + c] / still[k * 3 + c])));
    grid.push([ratio(0), ratio(1), ratio(2)]);
  }
  return grid;
}

const neutralGrid = (): Gain[] => Array.from({ length: GRID_COLUMNS * GRID_ROWS }, () => [1, 1, 1] as Gain);

// createGainTracker for each cell of the grid.
export function createGainGrid() {
  let grid = neutralGrid();
  let fresh = false;
  return {
    update(measure: Gain[] | null): Gain[] {
      if (measure) grid = fresh ? measure.map((g) => [...g] as Gain) : grid.map((g, k) => g.map((v, c) => v + EASE * (measure[k][c] - v)) as Gain);
      if (measure) fresh = false;
      return grid;
    },
    begin() {
      fresh = true;
    },
    reset() {
      grid = neutralGrid();
    },
  };
}

// The grid the shader shows eases toward the tracker's every frame, so the plate never steps.
export function easeGrid(shown: Gain[], target: Gain[], dtMs: number): Gain[] {
  const k = 1 - Math.exp(-dtMs / GRID_EASE_MS);
  for (let i = 0; i < shown.length; i++) for (let c = 0; c < 3; c++) shown[i][c] += k * (target[i][c] - shown[i][c]);
  return shown;
}
