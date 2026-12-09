export type SoundCue = "vanish" | "reappear" | "clones" | "clonesPop" | "blade" | "bladeEnd" | "substitution" | "substitutionEnd" | "fireballCharge" | "fireball" | "fireballEnd" | "hologram" | "hologramEnd";
export type SoundEvent = { at: number; kind: "caw" | "flap" | "crackle" | "knock" | "rumble"; duration: number; pitch: number; gain: number };

export const SOUND_WINDOW_S: Record<SoundCue, number> = { vanish: 2.5, reappear: 2, clones: 0.5, clonesPop: 0.5, blade: 1.5, bladeEnd: 0.4, substitution: 0.8, substitutionEnd: 0.5, fireballCharge: 1, fireball: 2.5, fireballEnd: 0.5, hologram: 0.8, hologramEnd: 0.3 };
const COUNTS: Record<SoundCue, { caws: number; flaps: number }> = { vanish: { caws: 4, flaps: 14 }, reappear: { caws: 2, flaps: 10 }, clones: { caws: 0, flaps: 0 }, clonesPop: { caws: 0, flaps: 0 }, blade: { caws: 0, flaps: 0 }, bladeEnd: { caws: 0, flaps: 0 }, substitution: { caws: 0, flaps: 0 }, substitutionEnd: { caws: 0, flaps: 0 }, fireballCharge: { caws: 0, flaps: 0 }, fireball: { caws: 0, flaps: 0 }, fireballEnd: { caws: 0, flaps: 0 }, hologram: { caws: 0, flaps: 0 }, hologramEnd: { caws: 0, flaps: 0 } };
const FLAP_S = 0.12;
// The clones' smoke: one long low noise burst.
const BLADE_END: SoundEvent = { at: 0, kind: "crackle", duration: 0.4, pitch: 0, gain: 0.5 };
const CRACKLES = 30;
const POOF: SoundEvent = { at: 0, kind: "flap", duration: 0.35, pitch: 0, gain: 0.6 };
// The log lands at 0.55 s and comes down from its bounce at 0.7 s (see logDrop).
const KNOCKS: SoundEvent[] = [
  { at: 0.55, kind: "knock", duration: 0.08, pitch: 0, gain: 0.6 },
  { at: 0.7, kind: "knock", duration: 0.08, pitch: 0, gain: 0.3 },
];

// The fireball: a rumble building through the charge, a roar with the jet, a whoosh as the ball leaves,
// a boom as it bursts, crackling through the burst.
const RUMBLE: SoundEvent = { at: 0, kind: "rumble", duration: 1, pitch: 0, gain: 0.5 };
const ROARS: SoundEvent[] = [
  { at: 0, kind: "flap", duration: 0.8, pitch: 0, gain: 0.5 },
  { at: 0.8, kind: "flap", duration: 0.6, pitch: 0, gain: 0.4 },
  { at: 1.4, kind: "flap", duration: 1, pitch: 0, gain: 0.9 },
];
const FIRE_CRACKLES = 20;

// The hologram: a hum as it forms, static crackling through it; one burst of static as it cuts out.
const HUM: SoundEvent = { at: 0, kind: "rumble", duration: 0.8, pitch: 0, gain: 0.4 };
const STATIC_CRACKLES = 12;
const STATIC_END: SoundEvent = { at: 0, kind: "crackle", duration: 0.3, pitch: 0, gain: 0.4 };
const BURST_S = 1.4;

// Times in seconds from the cue; every sound ends inside the cue's window.
export function crowSoundPlan(cue: SoundCue, rand: () => number): SoundEvent[] {
  if (cue === "clones" || cue === "clonesPop" || cue === "substitutionEnd" || cue === "fireballEnd") return [POOF];
  if (cue === "fireballCharge") return [RUMBLE];
  if (cue === "substitution") return [POOF, ...KNOCKS];
  if (cue === "bladeEnd") return [BLADE_END];
  if (cue === "hologramEnd") return [STATIC_END];
  if (cue === "hologram") {
    const events: SoundEvent[] = [HUM];
    for (let i = 0; i < STATIC_CRACKLES; i++) {
      const duration = 0.02 + 0.04 * rand();
      events.push({ at: rand() * (SOUND_WINDOW_S.hologram - duration), kind: "crackle", duration, pitch: 0, gain: 0.15 + 0.15 * rand() });
    }
    return events.sort((a, b) => a.at - b.at);
  }
  if (cue === "blade" || cue === "fireball") {
    const events: SoundEvent[] = cue === "fireball" ? [...ROARS] : [];
    for (let i = 0; i < (cue === "fireball" ? FIRE_CRACKLES : CRACKLES); i++) {
      const duration = 0.02 + 0.04 * rand();
      const from = cue === "fireball" ? BURST_S : 0;
      events.push({ at: from + rand() * (SOUND_WINDOW_S[cue] - from - duration), kind: "crackle", duration, pitch: 0, gain: 0.2 + 0.2 * rand() });
    }
    return events.sort((a, b) => a.at - b.at);
  }
  const window = SOUND_WINDOW_S[cue];
  const events: SoundEvent[] = [];
  for (let i = 0; i < COUNTS[cue].caws; i++) {
    const duration = 0.25 + 0.15 * rand();
    const pitch = 600 + 300 * rand();
    const gain = 0.3 + 0.15 * rand();
    events.push({ at: rand() * (window - duration), kind: "caw", duration, pitch, gain });
  }
  for (let i = 0; i < COUNTS[cue].flaps; i++) {
    const gain = 0.15 + 0.1 * rand();
    events.push({ at: rand() * (window - FLAP_S), kind: "flap", duration: FLAP_S, pitch: 0, gain });
  }
  return events.sort((a, b) => a.at - b.at);
}
