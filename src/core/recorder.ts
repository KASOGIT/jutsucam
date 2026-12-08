import type { Hand, HandFrame } from "./sealDetector";

export type RecordedFrame = { t: number; w: number; h: number; hands: Hand[] };
export type Recording = { frames: RecordedFrame[] };

// Captures hand frames for a fixed duration, to replay real poses as test fixtures.
export function createRecorder() {
  let startMs = 0;
  let endMs = 0;
  let frames: RecordedFrame[] | null = null;

  return {
    start(tMs: number, durationMs: number): void {
      startMs = tMs;
      endMs = tMs + durationMs;
      frames = [];
    },
    push(tMs: number, frame: HandFrame): Recording | null {
      if (!frames) return null;
      if (tMs >= endMs) {
        const done = { frames };
        frames = null;
        return done;
      }
      if (tMs >= startMs) frames.push({ t: tMs - startMs, w: frame.width, h: frame.height, hands: frame.hands });
      return null;
    },
  };
}
