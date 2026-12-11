import { describe, expect, it } from "vitest";
import { wrapWidth } from "../src/core/matte";

describe("wrapWidth", () => {
  it("is 8 px at 720p and scales with the frame height", () => {
    expect(wrapWidth(720)).toBe(8);
    expect(wrapWidth(360)).toBe(4);
    expect(wrapWidth(1080)).toBe(12);
  });
});
