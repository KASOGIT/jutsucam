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
  return {
    update(measure: Gain | null): Gain {
      if (measure) gain = gain.map((g, c) => g + EASE * (measure[c] - g)) as Gain;
      return gain;
    },
    begin() {},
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

export function backgroundGainGrid(_frame: Uint8ClampedArray, _plate: Uint8ClampedArray, _confidence: Float32Array, _width: number, _height: number): Gain[] | null {
  return null;
}

export function createGainGrid() {
  return {
    update(_measure: Gain[] | null): Gain[] {
      return [];
    },
    begin() {},
    reset() {},
  };
}

export function easeGrid(shown: Gain[], _target: Gain[], _dtMs: number): Gain[] {
  return shown;
}
