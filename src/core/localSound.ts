// Meet holds two mic mixes: only the first plays on the speakers too, so the user hears each cue once.
export function localPlays(mixes: number, monitor: boolean): boolean[] {
  return Array.from({ length: mixes }, (_, i) => monitor && i === 0);
}

export type LevelSample = { sent: number; effect: number };

const MIN_EFFECT = 0.05;
const MIN_SENT = 0.005;
const MIN_SAMPLES = 3;

// The local copy's gain, moved half way toward the level the call gets for the same effect.
export function matchGain(samples: LevelSample[], prev: number): number {
  const ratios = samples
    .filter((x) => x.effect >= MIN_EFFECT && x.sent >= MIN_SENT)
    .map((x) => x.sent / x.effect)
    .sort((a, b) => a - b);
  if (ratios.length < MIN_SAMPLES) return prev;
  const mid = ratios.length >> 1;
  const median = ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;
  return Math.min(2, Math.max(0.1, 0.5 * prev + 0.5 * median));
}
