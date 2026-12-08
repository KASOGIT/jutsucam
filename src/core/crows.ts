export type Crow = { x0: number; y0: number; dx: number; dy: number; speed: number; delay: number; size: number; phase: number; rise: number };
export type CrowFrame = { x: number; y: number; size: number; heading: number; alpha: number; frame: number };
type Point = { x: number; y: number };

export function sampleMaskPoints(_mask: Float32Array, _width: number, _height: number, _count: number, _rand: () => number): Point[] {
  return [{ x: -1, y: -1 }];
}

export function spawnCrows(_points: Point[], _width: number, _height: number, _rand: () => number): Crow[] {
  return [];
}

export function crowFrame(_crow: Crow, _s: number, _reverse: boolean): CrowFrame | null {
  return { x: 0, y: 0, size: 0, heading: 0, alpha: 0, frame: 0 };
}
