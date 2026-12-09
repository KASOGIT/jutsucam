// Meet holds two mic mixes: only the first plays on the speakers too, so the user hears each cue once.
export function localPlays(mixes: number, monitor: boolean): boolean[] {
  return Array.from({ length: mixes }, (_, i) => monitor && i === 0);
}

export type LevelSample = { sent: number; effect: number };

export function matchGain(_samples: LevelSample[], _prev: number): number {
  return -1;
}
