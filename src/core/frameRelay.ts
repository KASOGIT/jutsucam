export type RelayOutput = "processed" | "repeat" | "raw";
export type RelayDecision = { send: boolean; output: RelayOutput };

// Decides, per raw camera frame, whether to hand it to the engine and what Meet gets:
// a fresh processed frame, the last processed one again, or the raw frame. A frame sent at t is
// identified by t; replies to anything but the latest send are stale and dropped.
export function createFrameRelay(opts: { engineTimeoutMs: number; inFlightTimeoutMs: number }) {
  let failed = false;
  let inFlightMs: number | null = null;
  let lastProcessedMs = -Infinity;
  let fresh = false;

  return {
    onRaw(tMs: number): RelayDecision {
      if (failed) return { send: false, output: "raw" };
      const send = inFlightMs === null || tMs - inFlightMs >= opts.inFlightTimeoutMs;
      if (send) inFlightMs = tMs;
      let output: RelayOutput = "raw";
      if (fresh) output = "processed";
      else if (tMs - lastProcessedMs < opts.engineTimeoutMs) output = "repeat";
      fresh = false;
      return { send, output };
    },
    onProcessed(sentMs: number, tMs: number): boolean {
      if (failed || sentMs !== inFlightMs) return false;
      inFlightMs = null;
      lastProcessedMs = tMs;
      fresh = true;
      return true;
    },
    fail(): void {
      failed = true;
    },
  };
}
