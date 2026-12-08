export function maskToAlpha(mask: Float32Array, out?: Uint8ClampedArray): Uint8ClampedArray {
  return out ?? new Uint8ClampedArray(mask.length);
}
