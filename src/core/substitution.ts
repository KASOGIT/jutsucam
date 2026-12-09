import type { Box } from "./clones";
import type { VanishState } from "./vanishStateMachine";

export type SubstitutionStep = { segmenter: boolean; hidden: boolean; puffMs: number | null };
export type LogRect = { x: number; y: number; w: number; h: number };
export type LogPose = { dy: number; angle: number };

export function createSubstitutionController() {
  return {
    update(_state: VanishState, _tMs: number): SubstitutionStep {
      return { segmenter: false, hidden: false, puffMs: null };
    },
  };
}

export function logLayout(_box: Box | null, _width: number, _height: number): LogRect {
  return { x: 0, y: 0, w: 0, h: 0 };
}

export function logDrop(_tMs: number): LogPose | null {
  return null;
}
