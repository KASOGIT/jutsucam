import { describe, expect, it } from "vitest";
import { jutsuStatus, nextTab, readEngineStatus } from "../src/core/popupView";

describe("nextTab", () => {
  it("moves with the arrow keys and wraps at both ends", () => {
    expect(nextTab(0, "ArrowRight", 3)).toBe(1);
    expect(nextTab(2, "ArrowRight", 3)).toBe(0);
    expect(nextTab(1, "ArrowLeft", 3)).toBe(0);
    expect(nextTab(0, "ArrowLeft", 3)).toBe(2);
  });

  it("jumps to the first and last tab with Home and End", () => {
    expect(nextTab(1, "Home", 3)).toBe(0);
    expect(nextTab(0, "End", 3)).toBe(2);
  });

  it("ignores any other key", () => {
    expect(nextTab(1, "Enter", 3)).toBeNull();
    expect(nextTab(1, "ArrowDown", 3)).toBeNull();
  });
});

describe("jutsuStatus", () => {
  it("is empty while the engine has not answered", () => {
    expect(jutsuStatus("shadowClones", null, true)).toBe("");
    expect(jutsuStatus("crowVanish", null, false)).toBe("");
  });

  it("names the recorded gesture's hand count", () => {
    expect(jutsuStatus("shadowClones", { shadowClones: { hands: 2 } }, true)).toBe("recorded, 2 hands");
    expect(jutsuStatus("lightningBlade", { lightningBlade: { hands: 1 } }, true)).toBe("recorded, 1 hand");
  });

  it("says not recorded for clones and blade, and Tiger seal for crow vanish", () => {
    expect(jutsuStatus("shadowClones", {}, true)).toBe("not recorded");
    expect(jutsuStatus("lightningBlade", {}, true)).toBe("not recorded");
    expect(jutsuStatus("crowVanish", {}, true)).toBe("Tiger seal");
  });

  it("flags crow vanish without the empty-room photo", () => {
    expect(jutsuStatus("crowVanish", {}, false)).toBe("Tiger seal, needs room photo");
    expect(jutsuStatus("crowVanish", { crowVanish: { hands: 2 } }, false)).toBe("recorded, 2 hands, needs room photo");
    expect(jutsuStatus("shadowClones", {}, false)).toBe("not recorded");
  });
});

describe("readEngineStatus", () => {
  it("reads the gestures and photo flag the engine last stored", () => {
    expect(readEngineStatus({ gestures: { crowVanish: { samples: 30, hands: 2 }, lightningBlade: { samples: 20, hands: 1 } }, plate: true })).toEqual({
      gestures: { crowVanish: { hands: 2 }, lightningBlade: { hands: 1 } },
      plate: true,
    });
    expect(readEngineStatus({ gestures: {}, plate: false })).toEqual({ gestures: {}, plate: false });
  });

  it("is null when nothing usable is stored", () => {
    expect(readEngineStatus(undefined)).toBeNull();
    expect(readEngineStatus("x")).toBeNull();
    expect(readEngineStatus({ gestures: {} })).toBeNull();
    expect(readEngineStatus({ plate: true })).toBeNull();
  });

  it("drops unknown jutsus and entries without a 1 or 2 hand count", () => {
    const raw = { gestures: { rasengan: { hands: 2 }, shadowClones: { hands: 3 }, crowVanish: { hands: "2" }, lightningBlade: { hands: 2 } }, plate: true };
    expect(readEngineStatus(raw)).toEqual({ gestures: { lightningBlade: { hands: 2 } }, plate: true });
  });
});
