import type { VanishState } from "./vanishStateMachine";

export type Effect = { face: boolean; segmenter: boolean; glow: number; vanish: number };

export function createEffectController() {
  return {
    update(_state: VanishState, _tMs: number): Effect {
      return { face: false, segmenter: false, glow: -1, vanish: -1 };
    },
  };
}
