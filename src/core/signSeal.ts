export type SignSample = { classId: number; score: number };

export function createSignSealDetector() {
  return {
    update(_sample: SignSample | null, _tMs: number): boolean {
      return false;
    },
  };
}
