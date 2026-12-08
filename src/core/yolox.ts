export const YOLOX_SIZE = 416;
export const TIGER_CLASS = 2;

export function letterboxSize(_w: number, _h: number): { width: number; height: number } {
  return { width: 0, height: 0 };
}

export function rgbaToBgrChw(_rgba: Uint8ClampedArray, size: number): Float32Array {
  return new Float32Array(3 * size * size);
}

export function bestSign(_output: Float32Array, _anchors: number): { classId: number; score: number } {
  return { classId: -1, score: -1 };
}

export function signName(_classId: number): string {
  return "";
}
