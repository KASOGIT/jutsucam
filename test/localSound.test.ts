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
  it("moves half way to the sent / effect ratio", () => {
    expect(matchGain(0.2, 0.4, 1)).toBeCloseTo(0.75);
    expect(matchGain(0.3, 0.4, 0.5)).toBeCloseTo(0.625);
  });

  it("keeps the previous gain when the effect is not measurable or nothing is sent", () => {
    expect(matchGain(0.2, 0.0099, 0.8)).toBe(0.8);
    expect(matchGain(0.0009, 0.4, 0.8)).toBe(0.8);
    expect(matchGain(0, 0, 0.8)).toBe(0.8);
  });

  it("measures at the limits: effect 0.01, sent 0.001", () => {
    expect(matchGain(0.001, 0.01, 0.1)).toBeCloseTo(0.1);
  });

  it("never goes above 1 or below 0.1", () => {
    expect(matchGain(0.8, 0.4, 1)).toBe(1);
    expect(matchGain(0.001, 1, 0.1)).toBe(0.1);
  });
});
