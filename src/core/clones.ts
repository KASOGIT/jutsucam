import type { JutsuId } from "./settings";
import type { VanishState } from "./vanishStateMachine";

export type Box = { x0: number; y0: number; x1: number; y1: number };
export type CloneTransform = { dx: number; dy: number; scale: number; anchorX: number; anchorY: number };
export type CloneStep = { segmenter: boolean; alpha: number; chakra: number; puffMs: number | null };

export function activeJutsu(latched: JutsuId, _state: VanishState, _selected: JutsuId): JutsuId {
  return latched;
}

export function canStart(_jutsu: JutsuId, _hasPlate: boolean, _segmenterReady: boolean): boolean {
  return false;
}

export function createCloneController() {
  return {
    update(_state: VanishState, _tMs: number): CloneStep {
      return { segmenter: false, alpha: -1, chakra: -1, puffMs: null };
    },
  };
}

export function personBox(_mask: Float32Array, _width: number, _height: number): Box | null {
  return { x0: -1, y0: -1, x1: -1, y1: -1 };
}

export function cloneLayout(_box: Box, _width: number, _height: number): CloneTransform[] {
  return [];
}

export function pickDelayed(_stamps: number[], _nowMs: number, _delayMs: number): number | null {
  return -1;
}

export function cutoutAlpha(_mask: Float32Array, _out?: Uint8ClampedArray<ArrayBuffer>): Uint8ClampedArray<ArrayBuffer> {
  return new Uint8ClampedArray(0);
}
