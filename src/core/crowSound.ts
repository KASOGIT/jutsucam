export type SoundCue = "vanish" | "reappear" | "clones" | "clonesPop" | "blade" | "bladeEnd" | "substitution" | "substitutionEnd" | "fireballCharge" | "fireball" | "fireballEnd" | "hologram" | "hologramEnd" | "dustCubeCharge" | "dustCube" | "dustCubeEnd" | "vortexCharge" | "vortex" | "vortexEnd" | "reaperCharge" | "reaper" | "reaperEnd";
export type SoundEvent = { at: number; kind: "caw" | "flap" | "crackle" | "knock" | "rumble" | "charge" | "flash" | "glass"; duration: number; pitch: number; gain: number };

export const SOUND_WINDOW_S: Record<SoundCue, number> = { vanish: 2.5, reappear: 2, clones: 0.5, clonesPop: 0.5, blade: 1.5, bladeEnd: 0.4, substitution: 0.8, substitutionEnd: 0.5, fireballCharge: 1, fireball: 2.5, fireballEnd: 0.5, hologram: 0.8, hologramEnd: 0.3, dustCubeCharge: 1, dustCube: 2.5, dustCubeEnd: 1.6, vortexCharge: 1, vortex: 2.5, vortexEnd: 2, reaperCharge: 1, reaper: 2.5, reaperEnd: 2 };
const COUNTS: Record<SoundCue, { caws: number; flaps: number }> = { vanish: { caws: 4, flaps: 14 }, reappear: { caws: 2, flaps: 10 }, clones: { caws: 0, flaps: 0 }, clonesPop: { caws: 0, flaps: 0 }, blade: { caws: 0, flaps: 0 }, bladeEnd: { caws: 0, flaps: 0 }, substitution: { caws: 0, flaps: 0 }, substitutionEnd: { caws: 0, flaps: 0 }, fireballCharge: { caws: 0, flaps: 0 }, fireball: { caws: 0, flaps: 0 }, fireballEnd: { caws: 0, flaps: 0 }, hologram: { caws: 0, flaps: 0 }, hologramEnd: { caws: 0, flaps: 0 }, dustCubeCharge: { caws: 0, flaps: 0 }, dustCube: { caws: 0, flaps: 0 }, dustCubeEnd: { caws: 0, flaps: 0 }, vortexCharge: { caws: 0, flaps: 0 }, vortex: { caws: 0, flaps: 0 }, vortexEnd: { caws: 0, flaps: 0 }, reaperCharge: { caws: 0, flaps: 0 }, reaper: { caws: 0, flaps: 0 }, reaperEnd: { caws: 0, flaps: 0 } };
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
// The dust cube: a swelling rush while the cube grows (charge, then throw), a light flash at the burst, then a
// dust hiss; on the return, a swell as the cube reforms, then a puff and ringing glass with dust. No crackle.
const CUBE_CHARGE: SoundEvent = { at: 0, kind: "charge", duration: 1, pitch: 110, gain: 0.35 };
const CUBE_RISE: SoundEvent = { at: 0, kind: "charge", duration: 0.6, pitch: 220, gain: 0.45 };
const CUBE_FLASH: SoundEvent = { at: 0.6, kind: "flash", duration: 0.5, pitch: 0, gain: 0.7 };
const CUBE_DUST: SoundEvent = { at: 0.9, kind: "flap", duration: 1.4, pitch: 0, gain: 0.25 };
const CUBE_REFORM: SoundEvent = { at: 0, kind: "charge", duration: 0.6, pitch: 165, gain: 0.3 };
const SHATTER_PUFF: SoundEvent = { at: 0.6, kind: "flap", duration: 0.35, pitch: 0, gain: 0.6 };
const SHATTER_DUST: SoundEvent = { at: 0.75, kind: "flap", duration: 0.8, pitch: 0, gain: 0.25 };
const PINGS = 16;
const PINGS_FROM_S = 0.6;
const PINGS_TO_S = 1.5;
const PING_HZ: [number, number] = [1800, 4800];

// The vortex: a low swell through the charge, a swell as the person is sucked in and a soft whoosh as the dot
// closes; the whoosh as the dot reopens, then a swell as the person unfolds. No crackle.
const VORTEX_CHARGE: SoundEvent = { at: 0, kind: "charge", duration: 1, pitch: 80, gain: 0.3 };
const VORTEX_IN: SoundEvent = { at: 0, kind: "charge", duration: 1.2, pitch: 160, gain: 0.45 };
const VORTEX_CLOSE: SoundEvent = { at: 1.2, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 };
const VORTEX_OPEN: SoundEvent = { at: 0, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 };
const VORTEX_OUT: SoundEvent = { at: 0.3, kind: "charge", duration: 1, pitch: 160, gain: 0.4 };

// The reaper seal: a low rumble through the charge and as the ghost comes, a swell as the soul is pulled
// from 1 s and a whoosh as it is taken at 1.9 s; on the way back a swell as the ghost returns and a whoosh
// with the burst of flames at 1.2 s.
const REAPER_CHARGE: SoundEvent = { at: 0, kind: "rumble", duration: 1, pitch: 0, gain: 0.3 };
const REAPER_RISE: SoundEvent = { at: 0, kind: "rumble", duration: 0.6, pitch: 0, gain: 0.4 };
const REAPER_PULL: SoundEvent = { at: 1, kind: "charge", duration: 0.9, pitch: 120, gain: 0.4 };
const REAPER_TAKEN: SoundEvent = { at: 1.9, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 };
const REAPER_BACK: SoundEvent = { at: 0, kind: "charge", duration: 0.6, pitch: 90, gain: 0.3 };
const REAPER_BURST: SoundEvent = { at: 1.2, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 };

// Times in seconds from the cue; every sound ends inside the cue's window.
export function crowSoundPlan(cue: SoundCue, rand: () => number): SoundEvent[] {
  if (cue === "clones" || cue === "clonesPop" || cue === "substitutionEnd" || cue === "fireballEnd") return [POOF];
  if (cue === "fireballCharge") return [RUMBLE];
  if (cue === "substitution") return [POOF, ...KNOCKS];
  if (cue === "bladeEnd") return [BLADE_END];
  if (cue === "dustCubeCharge") return [CUBE_CHARGE];
  if (cue === "vortexCharge") return [VORTEX_CHARGE];
  if (cue === "vortex") return [VORTEX_IN, VORTEX_CLOSE];
  if (cue === "vortexEnd") return [VORTEX_OPEN, VORTEX_OUT];
  if (cue === "reaperCharge") return [REAPER_CHARGE];
  if (cue === "reaper") return [REAPER_RISE, REAPER_PULL, REAPER_TAKEN];
  if (cue === "reaperEnd") return [REAPER_BACK, REAPER_BURST];
  if (cue === "dustCube") return [CUBE_RISE, CUBE_FLASH, CUBE_DUST];
  if (cue === "dustCubeEnd") {
    const events: SoundEvent[] = [CUBE_REFORM, SHATTER_PUFF, SHATTER_DUST];
    for (let i = 0; i < PINGS; i++) {
      const duration = 0.3 + 0.3 * rand();
      const pitch = PING_HZ[0] + (PING_HZ[1] - PING_HZ[0]) * rand();
      events.push({ at: PINGS_FROM_S + rand() * (PINGS_TO_S - PINGS_FROM_S - duration), kind: "glass", duration, pitch, gain: 0.06 + 0.1 * rand() });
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
