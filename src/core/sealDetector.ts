export type Point = { x: number; y: number };
export type Hand = { score: number; landmarks: Point[] };
export type HandFrame = { width: number; height: number; hands: Hand[] };

export function evaluateSeal(_frame: HandFrame, _previous: boolean): boolean {
  return false;
}

export function createSealDetector() {
  return {
    update(_frame: HandFrame, _tMs: number): boolean {
      return false;
    },
  };
}
