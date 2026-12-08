export type Source = "engine" | "raw";

export function createFallbackSwitch(timeoutMs: number) {
  let lastEngineMs = -Infinity;
  let failed = false;
  return {
    engineFrame(tMs: number): void {
      lastEngineMs = tMs;
    },
    fail(): void {
      failed = true;
    },
    choose(tMs: number): Source {
      return !failed && tMs - lastEngineMs < timeoutMs ? "engine" : "raw";
    },
  };
}
