type Point = { x: number; y: number };
export type SharinganEye = { x: number; y: number; radius: number; alpha: number; contour: Point[] };

export function sharinganEyes(_landmarks: Point[], _width: number, _height: number, _glow: number): SharinganEye[] {
  return [];
}

export function createTomoeSpin() {
  return { update: (_tMs: number, _glow: number) => NaN };
}

export function tomoePoints(_x: number, _y: number, _radius: number, _angle: number): Point[] {
  return [];
}
