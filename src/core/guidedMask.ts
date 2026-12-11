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
// Both passes run in row order: a running sum along the row, then whole rows added up.
function boxMean(src: Float32Array, width: number, height: number, r: number, tmp: Float32Array, out: Float32Array) {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = 0; k < Math.min(r, width); k++) sum += src[row + k];
    for (let x = 0; x < width; x++) {
      if (x + r < width) sum += src[row + x + r];
      if (x - r - 1 >= 0) sum -= src[row + x - r - 1];
      tmp[row + x] = sum / (Math.min(width - 1, x + r) - Math.max(0, x - r) + 1);
    }
  }
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    const inv = 1 / (y1 - y0 + 1);
    const row = y * width;
    for (let x = 0; x < width; x++) out[row + x] = 0;
    for (let k = y0; k <= y1; k++) {
      const from = k * width;
      for (let x = 0; x < width; x++) out[row + x] += tmp[from + x];
    }
    for (let x = 0; x < width; x++) out[row + x] *= inv;
  }
}

// Scratch planes, kept between calls: the matte runs every frame.
let scratch: Float32Array[] = [];
const planes = (n: number) => {
  if (scratch[0]?.length !== n) scratch = Array.from({ length: 6 }, () => new Float32Array(n));
  return scratch;
};

// (A, B, floor, ceiling) interleaved per mask pixel. A and B are averaged over the window:
// alpha = A * luma + B. Where the window holds texture A can grow large: outside the person that
// would show the real room, inside it would punch holes in the person. The matte is held inside a
// band one mask pixel either side of the edge: with m the 3 x 3 mean of the mask (edges repeated),
// floor = 2m - 1 and ceiling = 2m, both clamped to [0, 1]. The upsample skips every pixel outside the
// band. A 3 x 3 min and max would give the same band with hard sides, which upsample to a staircase.
export function guidedCoefficients(mask: Float32Array, luma: Float32Array, width: number, height: number, radius = 2, eps = 0.001, out?: Float32Array): Float32Array {
  const n = width * height;
  const coef = out && out.length === n * 4 ? out : new Float32Array(n * 4);
  const [tmp, meanI, meanP, corrIP, corrII, prod] = planes(n);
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
  // Sum over 3, row then column, the edges repeated: the floor and the ceiling.
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) tmp[row + x] = mask[row + Math.max(0, x - 1)] + mask[row + x] + mask[row + Math.min(width - 1, x + 1)];
  }
  for (let y = 0; y < height; y++) {
    const up = Math.max(0, y - 1) * width;
    const row = y * width;
    const down = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      coef[i * 4] = meanI[i];
      coef[i * 4 + 1] = meanP[i];
      const m = (tmp[up + x] + tmp[i] + tmp[down + x]) / 9;
      coef[i * 4 + 2] = Math.max(0, 2 * m - 1);
      coef[i * 4 + 3] = Math.min(1, 2 * m);
    }
  }
  return coef;
}

// The coefficients read bilinearly at each fine pixel's centre, applied to its luma. White RGBA, the
// matte in alpha, ready for putImageData.
let columns: { x0: Int32Array; x1: Int32Array; fx: Float32Array } | null = null;
export function guidedUpsample(coef: Float32Array, width: number, height: number, fineLuma: Float32Array, fineWidth: number, fineHeight: number, out?: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  const rgba = out && out.length === fineWidth * fineHeight * 4 ? out : new Uint8ClampedArray(fineWidth * fineHeight * 4);
  const sx = width / fineWidth;
  const sy = height / fineHeight;
  if (columns?.x0.length !== fineWidth) columns = { x0: new Int32Array(fineWidth), x1: new Int32Array(fineWidth), fx: new Float32Array(fineWidth) };
  const { x0: cx0, x1: cx1, fx: cfx } = columns;
  for (let x = 0; x < fineWidth; x++) {
    const cx = Math.min(width - 1, Math.max(0, (x + 0.5) * sx - 0.5));
    cx0[x] = Math.floor(cx);
    cx1[x] = Math.min(width - 1, cx0[x] + 1);
    cfx[x] = cx - cx0[x];
  }
  for (let y = 0; y < fineHeight; y++) {
    const cy = Math.min(height - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(cy);
    const row0 = y0 * width;
    const row1 = Math.min(height - 1, y0 + 1) * width;
    const fy = cy - y0;
    for (let x = 0; x < fineWidth; x++) {
      const i00 = (row0 + cx0[x]) * 4;
      const i01 = (row0 + cx1[x]) * 4;
      const i10 = (row1 + cx0[x]) * 4;
      const i11 = (row1 + cx1[x]) * 4;
      const o = (y * fineWidth + x) * 4;
      rgba[o] = rgba[o + 1] = rgba[o + 2] = 255;
      // Outside the band the answer is known: no filter work.
      if (coef[i00 + 3] === 0 && coef[i01 + 3] === 0 && coef[i10 + 3] === 0 && coef[i11 + 3] === 0) {
        rgba[o + 3] = 0;
        continue;
      }
      if (coef[i00 + 2] === 1 && coef[i01 + 2] === 1 && coef[i10 + 2] === 1 && coef[i11 + 2] === 1) {
        rgba[o + 3] = 255;
        continue;
      }
      const fx = cfx[x];
      const w00 = (1 - fx) * (1 - fy);
      const w01 = fx * (1 - fy);
      const w10 = (1 - fx) * fy;
      const w11 = fx * fy;
      const a = coef[i00] * w00 + coef[i01] * w01 + coef[i10] * w10 + coef[i11] * w11;
      const b = coef[i00 + 1] * w00 + coef[i01 + 1] * w01 + coef[i10 + 1] * w10 + coef[i11 + 1] * w11;
      const floor = coef[i00 + 2] * w00 + coef[i01 + 2] * w01 + coef[i10 + 2] * w10 + coef[i11 + 2] * w11;
      const ceiling = coef[i00 + 3] * w00 + coef[i01 + 3] * w01 + coef[i10 + 3] * w10 + coef[i11 + 3] * w11;
      rgba[o + 3] = Math.max(floor, Math.min(ceiling, a * fineLuma[y * fineWidth + x] + b)) * 255;
    }
  }
  return rgba;
}
