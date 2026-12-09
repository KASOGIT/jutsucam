import type { Point } from "./blade";
import type { SharinganEye } from "./sharingan";
import type { VanishState } from "./vanishStateMachine";

export type VortexStep = { face: boolean; mask: number; plate: number; dark: number; twist: number; ribbons: number; dot: number; lines: number; blades: number; swirl: number };
export type Pivot = { x: number; y: number; radius: number };

const OFF: VortexStep = { face: false, mask: 0, plate: 0, dark: 0, twist: 0, ribbons: 0, dot: 0, lines: 0, blades: 0, swirl: 0 };

export function createVortexController() {
  return {
    update(_state: VanishState, _tMs: number): VortexStep {
      return OFF;
    },
  };
}

export function twirl(p: Point, _c: Point, _radius: number, _angle: number, _pinch: number): Point {
  return p;
}

export function ribbonAlpha(_dx: number, _dy: number, _threshold: number): number {
  return 1;
}

export function pickPivot(_eyes: SharinganEye[]): Pivot | null {
  return null;
}

export function spiralPoints(_c: Point, _inner: number, _outer: number, _turns: number, _steps: number, _phase = 0): Point[] {
  return [];
}

export function maskOutline(_landmarks: Point[]): Point[] {
  return [];
}
