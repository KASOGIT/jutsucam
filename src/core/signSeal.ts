import { TIGER_CLASS } from "./yolox";

export type SignSample = { classId: number; score: number };

const ENTER_SCORE = 0.5;
const HOLD_SCORE = 0.3;
const GRACE_MS = 250;

// Seal from the hand-sign model: the Tiger sign enters at 0.5, holds at 0.3, and survives misses
// (or frames where the model did not run, sample null) for 250 ms after the last qualifying sample.
export function createSignSealDetector() {
  let seal = false;
  let lastTigerMs = -Infinity;
  return {
    update(sample: SignSample | null, tMs: number): boolean {
      const needed = seal ? HOLD_SCORE : ENTER_SCORE;
      if (sample && sample.classId === TIGER_CLASS && sample.score >= needed) {
        seal = true;
        lastTigerMs = tMs;
      } else if (tMs - lastTigerMs > GRACE_MS) {
        seal = false;
      }
      return seal;
    },
  };
}
