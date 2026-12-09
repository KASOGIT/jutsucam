import type { VanishState } from "./vanishStateMachine";

export type HologramStep = { level: number; segmenter: boolean; face: boolean };
export type Offset = { x: number; y: number };

export function createHologramController() {
  return {
    update(_next: VanishState, _tMs: number): HologramStep {
      return { level: NaN, segmenter: false, face: false };
    },
  };
}

export function jitterOffsets(_seed: number, _strips: number, _max: number): number[] {
  return [NaN];
}

export function rimOffsets(_seed: number, _max: number): { green: Offset; purple: Offset } {
  return { green: { x: NaN, y: NaN }, purple: { x: NaN, y: NaN } };
}

export function bandPhase(_tMs: number): number {
  return NaN;
}

export function edgeBand(mask: Float32Array, _w: number, _h: number, _seed: number, _out?: Float32Array): Float32Array {
  return new Float32Array(mask.length).fill(NaN);
}
