export type Source = "engine" | "raw";

export function createFallbackSwitch(_timeoutMs: number) {
  return {
    engineFrame(_tMs: number): void {},
    fail(): void {},
    choose(_tMs: number): Source {
      return "engine";
    },
  };
}
