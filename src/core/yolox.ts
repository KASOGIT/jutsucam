// Naruto hand-sign detector (Kazuhito00/NARUTO-HandSignDetection, YOLOX-Nano, MIT).
// Input: 1x3x416x416 BGR, 0-255, letterboxed top-left on grey 114. Output: 1x3549x21 rows of
// [cx, cy, w, h, objectness, 16 class scores].
export const YOLOX_SIZE = 416;
export const YOLOX_ANCHORS = 3549;
const ROW = 21;
const CLASSES = 16;

// setting/labels.csv; the reference demo looks a class up at index classId + 1.
const LABELS = [
  "None", "Ne(Rat)", "Ushi(Ox)", "Tora(Tiger)", "U(Hare)", "Tatsu(Dragon)", "Mi(Snake)", "Uma(Horse)",
  "Hitsuji(Ram)", "Saru(Monkey)", "Tori(Bird)", "Inu(Dog)", "I(Boar)", "Gassho", "Unknown", "Mizunoe",
];
export const TIGER_CLASS = 2;

export function signName(classId: number): string {
  return LABELS[classId + 1] ?? `class ${classId}`;
}

export function letterboxSize(w: number, h: number): { width: number; height: number } {
  const ratio = Math.min(YOLOX_SIZE / w, YOLOX_SIZE / h);
  return { width: Math.floor(w * ratio), height: Math.floor(h * ratio) };
}

export function rgbaToBgrChw(rgba: Uint8ClampedArray, size: number): Float32Array {
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    out[i] = rgba[i * 4 + 2];
    out[plane + i] = rgba[i * 4 + 1];
    out[2 * plane + i] = rgba[i * 4];
  }
  return out;
}

export function bestSign(output: Float32Array, anchors: number): { classId: number; score: number } {
  let classId = 0;
  let score = 0;
  for (let a = 0; a < anchors; a++) {
    const base = a * ROW;
    const obj = output[base + 4];
    for (let c = 0; c < CLASSES; c++) {
      const s = obj * output[base + 5 + c];
      if (s > score) {
        score = s;
        classId = c;
      }
    }
  }
  return { classId, score };
}
