// Fast guided filter (He et al.): the 256 px person mask is fitted, window by window, as a linear
// function of the image's luma, and that function is applied to the full-res luma. The mask edge
// then follows the real edge of the person instead of a 5x upscaled staircase.

export function lumaOf(rgba: Uint8ClampedArray, out?: Float32Array): Float32Array {
  const n = rgba.length / 4;
  const luma = out && out.length === n ? out : new Float32Array(n);
  for (let i = 0; i < n; i++) luma[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  return luma;
}

// Mean over a (2r+1)^2 window, the window cut at the borders (each pixel averages what it covers).
function boxMean(src: Float32Array, width: number, height: number, r: number, tmp: Float32Array, out: Float32Array) {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      let sum = 0;
      for (let k = x0; k <= x1; k++) sum += src[row + k];
      tmp[row + x] = sum / (x1 - x0 + 1);
    }
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      let sum = 0;
      for (let k = y0; k <= y1; k++) sum += tmp[k * width + x];
      out[y * width + x] = sum / (y1 - y0 + 1);
    }
  }
}

// (A, B) interleaved per mask pixel, already averaged over the window: alpha = A * luma + B.
export function guidedCoefficients(mask: Float32Array, luma: Float32Array, width: number, height: number, radius = 2, eps = 0.001, out?: Float32Array): Float32Array {
  const n = width * height;
  const coef = out && out.length === n * 2 ? out : new Float32Array(n * 2);
  const tmp = new Float32Array(n);
  const meanI = new Float32Array(n);
  const meanP = new Float32Array(n);
  const corrIP = new Float32Array(n);
  const corrII = new Float32Array(n);
  const prod = new Float32Array(n);
  boxMean(luma, width, height, radius, tmp, meanI);
  boxMean(mask, width, height, radius, tmp, meanP);
  for (let i = 0; i < n; i++) prod[i] = luma[i] * mask[i];
  boxMean(prod, width, height, radius, tmp, corrIP);
  for (let i = 0; i < n; i++) prod[i] = luma[i] * luma[i];
  boxMean(prod, width, height, radius, tmp, corrII);
  // Reuse the buffers: corrIP becomes a, corrII becomes b.
  for (let i = 0; i < n; i++) {
    const a = (corrIP[i] - meanI[i] * meanP[i]) / (corrII[i] - meanI[i] * meanI[i] + eps);
    corrIP[i] = a;
    corrII[i] = meanP[i] - a * meanI[i];
  }
  boxMean(corrIP, width, height, radius, tmp, meanI);
  boxMean(corrII, width, height, radius, tmp, meanP);
  for (let i = 0; i < n; i++) {
    coef[i * 2] = meanI[i];
    coef[i * 2 + 1] = meanP[i];
  }
  return coef;
}

// The coefficients read bilinearly at each fine pixel's centre, applied to its luma. White RGBA, the
// matte in alpha, ready for putImageData.
export function guidedUpsample(coef: Float32Array, width: number, height: number, fineLuma: Float32Array, fineWidth: number, fineHeight: number, out?: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  const rgba = out && out.length === fineWidth * fineHeight * 4 ? out : new Uint8ClampedArray(fineWidth * fineHeight * 4);
  const sx = width / fineWidth;
  const sy = height / fineHeight;
  for (let y = 0; y < fineHeight; y++) {
    const cy = Math.min(height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(cy);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = cy - y0;
    for (let x = 0; x < fineWidth; x++) {
      const cx = Math.min(width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(cx);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = cx - x0;
      const i00 = (y0 * width + x0) * 2;
      const i01 = (y0 * width + x1) * 2;
      const i10 = (y1 * width + x0) * 2;
      const i11 = (y1 * width + x1) * 2;
      const w00 = (1 - fx) * (1 - fy);
      const w01 = fx * (1 - fy);
      const w10 = (1 - fx) * fy;
      const w11 = fx * fy;
      const a = coef[i00] * w00 + coef[i01] * w01 + coef[i10] * w10 + coef[i11] * w11;
      const b = coef[i00 + 1] * w00 + coef[i01 + 1] * w01 + coef[i10 + 1] * w10 + coef[i11 + 1] * w11;
      const o = (y * fineWidth + x) * 4;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = 255;
      rgba[o + 3] = (a * fineLuma[y * fineWidth + x] + b) * 255;
    }
  }
  return rgba;
}
