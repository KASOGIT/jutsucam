import { describe, expect, it } from "vitest";
import { createFallbackSwitch } from "../src/core/fallbackSwitch";

describe("fallbackSwitch", () => {
  it("uses raw frames before the engine produced any", () => {
    expect(createFallbackSwitch(500).choose(0)).toBe("raw");
  });

  it("uses engine frames until 500 ms without one, then raw", () => {
    const s = createFallbackSwitch(500);
    s.engineFrame(1000);
    expect(s.choose(1000)).toBe("engine");
    expect(s.choose(1499)).toBe("engine");
    expect(s.choose(1500)).toBe("raw");
  });

  it("returns to engine frames when they resume", () => {
    const s = createFallbackSwitch(500);
    s.engineFrame(1000);
    s.choose(2000);
    s.engineFrame(2100);
    expect(s.choose(2100)).toBe("engine");
  });

  it("stays on raw frames for good after an engine failure", () => {
    const s = createFallbackSwitch(500);
    s.engineFrame(1000);
    s.fail();
    expect(s.choose(1000)).toBe("raw");
    s.engineFrame(1100);
    expect(s.choose(1100)).toBe("raw");
  });
});
