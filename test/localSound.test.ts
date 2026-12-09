import { describe, expect, it } from "vitest";
import { localPlays, matchGain } from "../src/core/localSound";

describe("localPlays", () => {
  it("plays locally in the first mix only when the monitor is on", () => {
    expect(localPlays(2, true)).toEqual([true, false]);
    expect(localPlays(1, true)).toEqual([true]);
  });

  it("plays nowhere locally when the monitor is off or there is no mix", () => {
    expect(localPlays(2, false)).toEqual([false, false]);
    expect(localPlays(0, true)).toEqual([]);
  });
});

describe("matchGain", () => {
  const s = (sent: number, effect: number) => ({ sent, effect });

  it("moves half way to the median sent / effect ratio", () => {
    // Ratios 0.5, 0.4, 0.6: median 0.5; from 1, half way is 0.75.
    expect(matchGain([s(0.25, 0.5), s(0.2, 0.5), s(0.3, 0.5)], 1)).toBeCloseTo(0.75);
  });

  it("keeps the previous gain with fewer than 3 usable samples", () => {
    expect(matchGain([], 0.8)).toBe(0.8);
    expect(matchGain([s(0.2, 0.5), s(0.2, 0.5)], 0.8)).toBe(0.8);
  });

  it("ignores samples where the effect is quiet or nothing is sent (muted mic)", () => {
    const muted = [s(0, 0.5), s(0.001, 0.5), s(0.004, 0.5)];
    expect(matchGain(muted, 0.8)).toBe(0.8);
    const quiet = [s(0.3, 0.04), s(0.3, 0.01), s(0.2, 0.5)];
    expect(matchGain(quiet, 0.8)).toBe(0.8);
    // Usable at the limits: effect 0.05 and sent 0.005.
    expect(matchGain([s(0.005, 0.05), s(0.005, 0.05), s(0.005, 0.05)], 0.1)).toBeCloseTo(0.1);
  });

  it("clamps the gain between 0.1 and 2", () => {
    expect(matchGain([s(0.01, 1), s(0.01, 1), s(0.01, 1)], 0.1)).toBe(0.1);
    expect(matchGain([s(1, 0.1), s(1, 0.1), s(1, 0.1)], 2)).toBe(2);
  });
});
