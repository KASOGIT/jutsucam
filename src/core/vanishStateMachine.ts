export type VanishState = "IDLE" | "CHARGING" | "VANISH" | "VANISHED" | "REAPPEAR";

export function createVanishStateMachine(_deps: { hasPlate: () => boolean }) {
  return {
    update(_seal: boolean, _tMs: number): VanishState {
      return "IDLE";
    },
  };
}
