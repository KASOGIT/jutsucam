export type RelayOutput = "processed" | "repeat" | "raw";
export type RelayDecision = { send: boolean; output: RelayOutput };

export function createFrameRelay(_opts: { engineTimeoutMs: number; inFlightTimeoutMs: number }) {
  return {
    onRaw(_tMs: number): RelayDecision {
      return { send: false, output: "processed" };
    },
    onProcessed(_tMs: number): void {},
    fail(): void {},
  };
}
