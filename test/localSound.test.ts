import { describe, expect, it } from "vitest";
import { localPlays } from "../src/core/localSound";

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
