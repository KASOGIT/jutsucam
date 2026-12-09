// Meet holds two mic mixes: only the first plays on the speakers too, so the user hears each cue once.
export function localPlays(mixes: number, monitor: boolean): boolean[] {
  return Array.from({ length: mixes }, (_, i) => monitor && i === 0);
}

const MIN_EFFECT = 0.01;
const MIN_SENT = 0.001;

// The local copy's gain, moved half way toward the level the call got for the same effect (RMS, 0 to 1).
// Capped at 1: a higher ratio means voice or the local copy leaking into the mic, never Meet boosting the effect.
export function matchGain(sent: number, effect: number, prev: number): number {
  if (effect < MIN_EFFECT || sent < MIN_SENT) return prev;
  return Math.min(1, Math.max(0.1, 0.5 * prev + 0.5 * (sent / effect)));
}
