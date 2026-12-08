import type { Effect } from "./effectController";

export type RevealPlan = "frame" | "plate" | "blend";

const ASPECT_TOLERANCE = 0.01;

// What the output shows this frame: the frame, the plate alone, or the plate blended through the person mask.
export function revealPlan(effect: Effect, hasPlate: boolean, segmenterReady: boolean): RevealPlan {
  if (!hasPlate || effect.vanish <= 0) return "frame";
  if (effect.vanish >= 1) return "plate";
  return effect.segmenter && segmenterReady ? "blend" : "frame";
}

// A plate from another aspect ratio would be stretched and no longer line up with the room.
export function plateFits(plate: { width: number; height: number }, width: number, height: number): boolean {
  const aspect = width / height;
  return Math.abs(plate.width / plate.height - aspect) / aspect <= ASPECT_TOLERANCE;
}
