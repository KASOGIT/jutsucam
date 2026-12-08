export type CompositeInput = {
  frame: Uint8ClampedArray;
  plate: Uint8ClampedArray;
  mask: Float32Array;
  vanish: number;
};

export function compositeCpu(input: CompositeInput): Uint8ClampedArray {
  return new Uint8ClampedArray(input.frame.length);
}
