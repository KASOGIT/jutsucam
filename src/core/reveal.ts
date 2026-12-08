import type { Effect } from "./effectController";

export type RevealPlan = "frame" | "plate" | "blend";

export function revealPlan(_effect: Effect, _hasPlate: boolean, _segmenterReady: boolean): RevealPlan {
  return "blend";
}

export function plateFits(_plate: { width: number; height: number }, _width: number, _height: number): boolean {
  return false;
}
