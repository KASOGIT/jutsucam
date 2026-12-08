type Point = { x: number; y: number };
export type Bolt = { main: Point[]; branches: Point[][] };
export type LightningFrame = { reach: number; alpha: number; strike: number };

export const BOLT_COUNT = 8;

// Each tracked eye in px, else the frame center; eyes are fractions of the frame.
export function lightningOrigins(_eyes: Point[], _width: number, _height: number): Point[] {
  return [];
}

// Forked bolts from the origins to the frame edges, evenly spread around; the same seed gives the same bolts.
export function lightningBolts(_origins: Point[], _width: number, _height: number, _seed: number): Bolt[] {
  return [];
}

// At progress p over 800 ms: how far the bolts have reached, how bright they are, and which re-strike is showing.
export function lightningFrame(_p: number): LightningFrame {
  return { reach: 0, alpha: 0, strike: 0 };
}
