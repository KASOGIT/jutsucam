// Meet holds two mic mixes: only the first plays on the speakers too, so the user hears each cue once.
export function localPlays(mixes: number, monitor: boolean): boolean[] {
  return Array.from({ length: mixes }, (_, i) => monitor && i === 0);
}
