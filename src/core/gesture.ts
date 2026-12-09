import type { Point } from "./blade";

export type RecordedJutsu = "shadowClones" | "lightningBlade";
export type Sample = { hands: Point[][]; aspect: number };
export type Recordings = Partial<Record<RecordedJutsu, Sample[]>>;
export type RecordStep = { done: false } | { done: true; samples: Sample[] } | { done: true; error: string };

export function normalizePose(_hands: Point[][], _aspect: number): Float32Array | null {
  return null;
}

export function poseDistance(_a: Float32Array, _b: Float32Array): number {
  return -1;
}

export function createRecorder(_durationMs: number, _minSamples: number) {
  return {
    push(_sample: Sample, _tMs: number): RecordStep {
      return { done: false };
    },
  };
}

export function readRecordings(_raw: unknown): Recordings {
  return { shadowClones: [] };
}
