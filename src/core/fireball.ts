import type { Anchor, Point } from "./blade";
import type { JutsuId } from "./settings";
import type { VanishState } from "./vanishStateMachine";

export type FireballStep = { face: boolean; charge: number; flight: number; burn: number; smoke: number; puffMs: number | null };
export type Ember = { start: Point; mouth: Point };

export function createFireballController() {
  return {
    update(_state: VanishState, _tMs: number): FireballStep {
      return { face: false, charge: 0, flight: 0, burn: 0, smoke: 0, puffMs: null };
    },
  };
}

export const autoEndMs = (_jutsu: JutsuId): number | null => null;

export const mouthAnchor = (_landmarks: Point[] | null, _width: number, _height: number): Anchor | null => null;

export const launchPoint = (_last: Anchor | null, _width: number, _height: number): Anchor => ({ x: 0, y: 0, r: 0 });

export const fireballBall = (origin: Anchor, _width: number, _height: number, _u: number): Anchor => origin;

export const emberFrame = (_ember: Ember, _ageMs: number): { x: number; y: number; alpha: number } | null => null;
