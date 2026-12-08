export type CompositeInput = {
  frame: Uint8ClampedArray;
  plate: Uint8ClampedArray;
  mask: Float32Array;
  vanish: number;
};

export function compositeCpu({ frame, plate, mask, vanish }: CompositeInput): Uint8ClampedArray {
  if (vanish >= 1) return plate.slice();
  const out = frame.slice();
  for (let p = 0; p < mask.length; p++) {
    const k = mask[p] * vanish;
    if (k === 0) continue;
    for (let c = p * 4; c < p * 4 + 3; c++) out[c] = frame[c] + (plate[c] - frame[c]) * k;
  }
  return out;
}
