export type Point = { x: number; y: number };
import type { VanishState } from "./vanishStateMachine";

export type Anchor = { x: number; y: number; r: number };
export type BladeStep = { hands: boolean; power: number; dim: number };
export type Spark = { x0: number; y0: number; vx: number; vy: number };

export function createBladeController() {
  return {
    update(_state: VanishState, _tMs: number): BladeStep {
      return { hands: false, power: -1, dim: -1 };
    },
  };
}

export function bladeAnchor(_hands: { x: number; y: number }[][], _width: number, _height: number): Anchor | null {
  return { x: -1, y: -1, r: -1 };
}

export function createAnchorSmoother() {
  return {
    update(_anchor: Anchor | null, _tMs: number): Anchor | null {
      return { x: -1, y: -1, r: -1 };
    },
    reset() {},
  };
}

export function handArcs(_anchor: Anchor, _seed: number): Point[][] {
  return [];
}

export function spawnSparks(_anchor: Anchor, _count: number, _rand: () => number): Spark[] {
  return [];
}

export function sparkFrame(_spark: Spark, _ageMs: number): { x: number; y: number; alpha: number } | null {
  return null;
}
