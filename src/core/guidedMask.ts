export function lumaOf(rgba: Uint8ClampedArray, out?: Float32Array): Float32Array {
  return out ?? new Float32Array(rgba.length / 4);
}

export function guidedCoefficients(mask: Float32Array, _luma: Float32Array, _width: number, _height: number, _radius = 2, _eps = 0.001, out?: Float32Array): Float32Array {
  return out ?? new Float32Array(mask.length * 2);
}

export function guidedUpsample(_coef: Float32Array, _width: number, _height: number, _fineLuma: Float32Array, fineWidth: number, fineHeight: number, out?: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  return out ?? new Uint8ClampedArray(fineWidth * fineHeight * 4);
}
