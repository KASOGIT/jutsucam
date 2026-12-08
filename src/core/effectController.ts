import { CHARGE_MS, REAPPEAR_MS, VANISH_MS, type VanishState } from "./vanishStateMachine";

export type Effect = { face: boolean; segmenter: boolean; glow: number; vanish: number };

const ramp = (elapsedMs: number, durationMs: number) => Math.min(1, elapsedMs / durationMs);

// Which extra models run and how far the glow and the vanish have gone, from the state and the time spent in it.
export function createEffectController() {
  let current: VanishState | null = null;
  let enteredMs = 0;
  return {
    update(state: VanishState, tMs: number): Effect {
      if (state !== current) {
        current = state;
        enteredMs = tMs;
      }
      const elapsed = tMs - enteredMs;
      return {
        face: state === "CHARGING" || state === "VANISH",
        segmenter: state === "VANISH" || state === "REAPPEAR",
        // The eyes keep glowing as the crows burst out, and fade with the body.
        glow: state === "CHARGING" ? ramp(elapsed, CHARGE_MS) : state === "VANISH" ? 1 - ramp(elapsed, VANISH_MS) : 0,
        vanish:
          state === "VANISH" ? ramp(elapsed, VANISH_MS)
          : state === "VANISHED" ? 1
          : state === "REAPPEAR" ? 1 - ramp(elapsed, REAPPEAR_MS)
          : 0,
      };
    },
  };
}
