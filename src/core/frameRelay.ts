export type RelayOutput = "processed" | "repeat" | "raw";
export type RelayDecision = { send: boolean; output: RelayOutput };

// Decides, per raw camera frame, whether to hand it to the engine and what Meet gets:
// a fresh processed frame, the last processed one again, or the raw frame.
export function createFrameRelay(opts: { engineTimeoutMs: number; inFlightTimeoutMs: number }) {
  let failed = false;
  let inFlightSinceMs: number | null = null;
  let lastProcessedMs = -Infinity;
  let fresh = false;

  return {
    onRaw(tMs: number): RelayDecision {
      if (failed) return { send: false, output: "raw" };
      const send = inFlightSinceMs === null || tMs - inFlightSinceMs >= opts.inFlightTimeoutMs;
      if (send) inFlightSinceMs = tMs;
      let output: RelayOutput = "raw";
      if (fresh) output = "processed";
      else if (tMs - lastProcessedMs < opts.engineTimeoutMs) output = "repeat";
      fresh = false;
      return { send, output };
    },
    onProcessed(tMs: number): void {
      inFlightSinceMs = null;
      lastProcessedMs = tMs;
      fresh = true;
    },
    fail(): void {
      failed = true;
    },
  };
}
