type Point = { x: number; y: number };
export type ShockRing = { x: number; y: number; radius: number; width: number; alpha: number };

// Between the eyes when the face is tracked, else the frame center; eyes are fractions of the frame.
export function shockCenter(_eyes: Point[], _width: number, _height: number): Point {
  return { x: 0, y: 0 };
}

// The ring at progress p (0 to 1): from the center out past the farthest frame corner, thinning and fading.
export function shockRing(_p: number, _center: Point, _width: number, _height: number): ShockRing {
  return { x: 0, y: 0, radius: 0, width: 0, alpha: 0 };
}
