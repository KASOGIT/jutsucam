export type VanishState = "IDLE" | "CHARGING" | "VANISH" | "VANISHED" | "REAPPEAR";

const ARM_HOLD_MS = 150;
export const CHARGE_MS = 1000;
const LOST_MS = 250;
export const VANISH_MS = 2500;
const REAPPEAR_HOLD_MS = 1000;
export const REAPPEAR_MS = 2000;

// autoEndMs: how long VANISHED lasts before it ends by itself; null (or absent) waits for the gesture.
export function createVanishStateMachine(deps: { canArm: () => boolean; autoEndMs?: () => number | null }) {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  let sealSinceMs: number | null = null;
  let lostSinceMs: number | null = null;
  let released = true;

  const enter = (next: VanishState, tMs: number, seal: boolean) => {
    state = next;
    enteredMs = tMs;
    sealSinceMs = null;
    lostSinceMs = null;
    released = !seal;
  };

  const heldFor = (seal: boolean, tMs: number) => {
    if (!seal) {
      sealSinceMs = null;
      return 0;
    }
    sealSinceMs ??= tMs;
    return tMs - sealSinceMs;
  };

  return {
    update(seal: boolean, tMs: number): VanishState {
      if (!seal) released = true;
      switch (state) {
        case "IDLE":
          if (released && deps.canArm() && heldFor(seal, tMs) >= ARM_HOLD_MS) enter("CHARGING", tMs, seal);
          break;
        case "CHARGING":
          if (seal) {
            lostSinceMs = null;
            if (tMs - enteredMs >= CHARGE_MS) enter("VANISH", tMs, seal);
          } else {
            lostSinceMs ??= tMs;
            if (tMs - lostSinceMs > LOST_MS) enter("IDLE", tMs, seal);
          }
          break;
        case "VANISH":
          if (tMs - enteredMs >= VANISH_MS) enter("VANISHED", tMs, seal);
          break;
        case "VANISHED": {
          const auto = deps.autoEndMs?.() ?? null;
          if ((released && heldFor(seal, tMs) >= REAPPEAR_HOLD_MS) || (auto !== null && tMs - enteredMs >= auto)) enter("REAPPEAR", tMs, seal);
          break;
        }
        case "REAPPEAR":
          if (tMs - enteredMs >= REAPPEAR_MS) enter("IDLE", tMs, seal);
          break;
      }
      return state;
    },
  };
}
