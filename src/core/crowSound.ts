export type SoundCue = "vanish" | "reappear";
export type SoundEvent = { at: number; kind: "caw" | "flap"; duration: number; pitch: number; gain: number };

export const SOUND_WINDOW_S: Record<SoundCue, number> = { vanish: 0, reappear: 0 };

export function crowSoundPlan(_cue: SoundCue, _rand: () => number): SoundEvent[] {
  return [];
}
