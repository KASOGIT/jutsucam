import { CHARGE_MS, REAPPEAR_MS, VANISH_MS, type VanishState } from "./vanishStateMachine";

export type Effect = { face: boolean; segmenter: boolean; glow: number; vanish: number; sinceVanishMs: number | null; morph: number; flare: number; atmosphere: number; lightning: number | null };

const ramp = (elapsedMs: number, durationMs: number) => Math.min(1, elapsedMs / durationMs);
// The Mangekyō forms over the last 400 ms of the charge.
const MORPH_START_MS = 600;
const FLARE_MS = 300;
const LIGHTNING_MS = 800;

// Which extra models run and how far the glow and the vanish have gone, from the state and the time spent in it.
export function createEffectController() {
  let current: VanishState | null = null;
  let enteredMs = 0;
  // Feathers keep falling after the body is gone: a clock from the start of VANISH through VANISHED.
  let vanishStartMs: number | null = null;
  return {
    update(state: VanishState, tMs: number): Effect {
      if (state !== current) {
        current = state;
        enteredMs = tMs;
        if (state === "VANISH") vanishStartMs = tMs;
        else if (state !== "VANISHED") vanishStartMs = null;
      }
      const elapsed = tMs - enteredMs;
      return {
        face: state === "CHARGING" || state === "VANISH" || state === "REAPPEAR",
        segmenter: state === "VANISH" || state === "REAPPEAR",
        // The eyes keep glowing as the crows burst out, fade with the body, and come back with it.
        glow:
          state === "CHARGING" ? ramp(elapsed, CHARGE_MS)
          : state === "VANISH" ? 1 - ramp(elapsed, VANISH_MS)
          : state === "REAPPEAR" ? ramp(elapsed, REAPPEAR_MS)
          : 0,
        vanish:
          state === "VANISH" ? ramp(elapsed, VANISH_MS)
          : state === "VANISHED" ? 1
          : state === "REAPPEAR" ? 1 - ramp(elapsed, REAPPEAR_MS)
          : 0,
        sinceVanishMs: vanishStartMs === null ? null : tMs - vanishStartMs,
        morph:
          state === "CHARGING" ? Math.max(0, ramp(elapsed - MORPH_START_MS, CHARGE_MS - MORPH_START_MS))
          : state === "IDLE" ? 0
          : 1,
        flare: state === "VANISH" ? 1 - ramp(elapsed, FLARE_MS) : 0,
        // The genjutsu builds with the charge and lifts as the body goes, leaving a plain empty room.
        atmosphere:
          state === "CHARGING" ? ramp(elapsed, CHARGE_MS)
          : state === "VANISH" ? 1 - ramp(elapsed, VANISH_MS)
          : 0,
        lightning: state === "VANISH" && elapsed < LIGHTNING_MS ? elapsed / LIGHTNING_MS : null,
      };
    },
  };
}
