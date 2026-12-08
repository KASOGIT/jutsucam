export type Gain = [number, number, number];

// Blends this frame's person mask into the last one, so the edge stops flickering; a new size starts over.
export function smoothMask(_prev: Float32Array | undefined, _next: Float32Array, _keep: number): Float32Array {
  return new Float32Array(0);
}

// Per-channel ratio live / plate over the background (confidence < 0.2), clamped to 0.7-1.4; null under 5% background.
export function backgroundGain(_frame: Uint8ClampedArray, _plate: Uint8ClampedArray, _confidence: Float32Array): Gain | null {
  return null;
}

// Eases the plate's gain toward each new measure so the room does not pulse with the camera.
export function createGainTracker() {
  return {
    update(_measure: Gain | null): Gain {
      return [0, 0, 0];
    },
    reset() {},
  };
}

export function applyGain(_src: Uint8ClampedArray, _gain: Gain, _out?: Uint8ClampedArray): Uint8ClampedArray {
  return new Uint8ClampedArray(0);
}
