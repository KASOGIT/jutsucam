export type SoundCue = "vanish" | "reappear" | "clones" | "clonesPop" | "blade" | "bladeEnd" | "substitution" | "substitutionEnd" | "fireballCharge" | "fireball" | "fireballEnd" | "hologram" | "hologramEnd" | "dustCubeCharge" | "dustCube" | "dustCubeEnd";
export type SoundEvent = { at: number; kind: "caw" | "flap" | "crackle" | "knock" | "rumble" | "charge" | "bang" | "glass"; duration: number; pitch: number; gain: number };

export const SOUND_WINDOW_S: Record<SoundCue, number> = { vanish: 2.5, reappear: 2, clones: 0.5, clonesPop: 0.5, blade: 1.5, bladeEnd: 0.4, substitution: 0.8, substitutionEnd: 0.5, fireballCharge: 1, fireball: 2.5, fireballEnd: 0.5, hologram: 0.8, hologramEnd: 0.3, dustCubeCharge: 1, dustCube: 2.5, dustCubeEnd: 1.6 };
const COUNTS: Record<SoundCue, { caws: number; flaps: number }> = { vanish: { caws: 4, flaps: 14 }, reappear: { caws: 2, flaps: 10 }, clones: { caws: 0, flaps: 0 }, clonesPop: { caws: 0, flaps: 0 }, blade: { caws: 0, flaps: 0 }, bladeEnd: { caws: 0, flaps: 0 }, substitution: { caws: 0, flaps: 0 }, substitutionEnd: { caws: 0, flaps: 0 }, fireballCharge: { caws: 0, flaps: 0 }, fireball: { caws: 0, flaps: 0 }, fireballEnd: { caws: 0, flaps: 0 }, hologram: { caws: 0, flaps: 0 }, hologramEnd: { caws: 0, flaps: 0 }, dustCubeCharge: { caws: 0, flaps: 0 }, dustCube: { caws: 0, flaps: 0 }, dustCubeEnd: { caws: 0, flaps: 0 } };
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

// The hologram is discreet: a quiet hum as it forms, a shorter, quieter one as it fades.
const HUM: SoundEvent = { at: 0, kind: "rumble", duration: 0.8, pitch: 0, gain: 0.2 };
const HUM_END: SoundEvent = { at: 0, kind: "rumble", duration: 0.3, pitch: 0, gain: 0.15 };
const BURST_S = 1.4;
// The dust cube: a rumble through the charge, a whoosh with the throw, a boom with the flash, then
// soft crumbling through the dust; a soft rumble as the cube reforms, then it breaks like glass.
const CUBE_CHARGE: SoundEvent = { at: 0, kind: "rumble", duration: 1, pitch: 0, gain: 0.4 };
const CUBE_WHOOSH: SoundEvent = { at: 0, kind: "flap", duration: 0.6, pitch: 0, gain: 0.5 };
const CUBE_BOOM: SoundEvent = { at: 0.6, kind: "rumble", duration: 0.8, pitch: 0, gain: 0.8 };
const CRUMBLES = 30;
const CRUMBLE_FROM_S = 0.9;
// The dust is done by 2.3 s, before the cue window ends.
const CRUMBLE_TO_S = 2.3;
const CUBE_REFORM: SoundEvent = { at: 0, kind: "rumble", duration: 0.5, pitch: 0, gain: 0.3 };
// The cube breaking like glass as the person comes back: an impact, a rush of air, and the pieces tinkling.
const SHATTER_KNOCK: SoundEvent = { at: 0.6, kind: "knock", duration: 0.1, pitch: 0, gain: 0.9 };
const SHATTER_WHOOSH: SoundEvent = { at: 0.6, kind: "flap", duration: 0.4, pitch: 0, gain: 0.5 };
const SHARDS = 24;
const SHARDS_FROM_S = 0.6;
const SHARDS_TO_S = 1.4;

// Times in seconds from the cue; every sound ends inside the cue's window.
export function crowSoundPlan(cue: SoundCue, rand: () => number): SoundEvent[] {
  if (cue === "clones" || cue === "clonesPop" || cue === "substitutionEnd" || cue === "fireballEnd") return [POOF];
  if (cue === "fireballCharge") return [RUMBLE];
  if (cue === "substitution") return [POOF, ...KNOCKS];
  if (cue === "bladeEnd") return [BLADE_END];
  if (cue === "dustCubeCharge") return [CUBE_CHARGE];
  if (cue === "dustCubeEnd") {
    const events: SoundEvent[] = [CUBE_REFORM, SHATTER_KNOCK, SHATTER_WHOOSH];
    for (let i = 0; i < SHARDS; i++) {
      const duration = 0.02 + 0.04 * rand();
      events.push({ at: SHARDS_FROM_S + rand() * (SHARDS_TO_S - SHARDS_FROM_S - duration), kind: "crackle", duration, pitch: 0, gain: 0.15 + 0.25 * rand() });
    }
    return events.sort((a, b) => a.at - b.at);
  }
  if (cue === "dustCube") {
    const events: SoundEvent[] = [CUBE_WHOOSH, CUBE_BOOM];
    for (let i = 0; i < CRUMBLES; i++) {
      const duration = 0.02 + 0.05 * rand();
      events.push({ at: CRUMBLE_FROM_S + rand() * (CRUMBLE_TO_S - CRUMBLE_FROM_S - duration), kind: "crackle", duration, pitch: 0, gain: 0.1 + 0.15 * rand() });
    }
    return events.sort((a, b) => a.at - b.at);
  }
  if (cue === "hologram") return [HUM];
  if (cue === "hologramEnd") return [HUM_END];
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
