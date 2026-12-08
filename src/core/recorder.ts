import type { Hand, HandFrame } from "./sealDetector";

export type RecordedFrame = { t: number; w: number; h: number; hands: Hand[] };
export type Recording = { frames: RecordedFrame[] };

export function createRecorder() {
  return {
    start(_tMs: number, _durationMs: number): void {},
    push(_tMs: number, _frame: HandFrame): Recording | null {
      return null;
    },
  };
}
