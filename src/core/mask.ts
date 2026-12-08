// Segmenter confidence (0..1 per pixel) as black RGBA pixels whose alpha is the confidence, ready
// to cut the plate to the person's shape with a "source-in" draw.
export function maskToAlpha(mask: Float32Array, out?: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  const rgba = out && out.length === mask.length * 4 ? out : new Uint8ClampedArray(mask.length * 4);
  for (let i = 0; i < mask.length; i++) {
    rgba[i * 4] = 0;
    rgba[i * 4 + 1] = 0;
    rgba[i * 4 + 2] = 0;
    rgba[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, mask[i])) * 255);
  }
  return rgba;
}
