type Point = { x: number; y: number };
const BAND = 0.08;
export type ShockRing = { x: number; y: number; radius: number; width: number; alpha: number };

// Between the eyes when the face is tracked, else the frame center; eyes are fractions of the frame.
export function shockCenter(eyes: Point[], width: number, height: number): Point {
  if (!eyes.length) return { x: width / 2, y: height / 2 };
  const x = eyes.reduce((sum, e) => sum + e.x, 0) / eyes.length;
  const y = eyes.reduce((sum, e) => sum + e.y, 0) / eyes.length;
  return { x: x * width, y: y * height };
}

// The ring at progress p (0 to 1): from the center out past the farthest frame corner, thinning and fading.
export function shockRing(p: number, center: Point, width: number, height: number): ShockRing {
  const far = Math.hypot(Math.max(center.x, width - center.x), Math.max(center.y, height - center.y));
  return { x: center.x, y: center.y, radius: p * far, width: BAND * height * (1 - 0.6 * p), alpha: 1 - p };
}
