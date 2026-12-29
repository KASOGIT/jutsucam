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

  it("names the number of steps of a combination", () => {
    expect(jutsuStatus("fireball", { fireball: { hands: 1, steps: 3 } }, true)).toBe("recorded, 1 hand, 3 steps");
    expect(jutsuStatus("crowVanish", { crowVanish: { hands: 2, steps: 2 } }, false)).toBe("recorded, 2 hands, 2 steps, needs room photo");
    expect(jutsuStatus("fireball", { fireball: { hands: 1, steps: 1 } }, true)).toBe("recorded, 1 hand");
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

  it("flags the substitution without the empty-room photo too", () => {
    expect(jutsuStatus("substitution", {}, false)).toBe("not recorded, needs room photo");
    expect(jutsuStatus("substitution", { substitution: { hands: 1 } }, false)).toBe("recorded, 1 hand, needs room photo");
    expect(jutsuStatus("substitution", {}, true)).toBe("not recorded");
  });

  it("asks the dust cube and the vortex vanish for the room photo", () => {
    expect(jutsuStatus("dustCube", {}, false)).toBe("not recorded, needs room photo");
    expect(jutsuStatus("vortexVanish", { vortexVanish: { hands: 2 } }, false)).toBe("recorded, 2 hands, needs room photo");
    expect(jutsuStatus("vortexVanish", {}, true)).toBe("not recorded");
    expect(jutsuStatus("reaperSeal", { reaperSeal: { hands: 2 } }, false)).toBe("recorded, 2 hands, needs room photo");
    expect(jutsuStatus("reaperSeal", { reaperSeal: { hands: 2 } }, true)).toBe("recorded, 2 hands");
    expect(readEngineStatus({ dustCube: { samples: 30, hands: 2 } }, true)).toEqual({ gestures: { dustCube: { hands: 2 } }, plate: true });
  });

  it("does not ask the hologram for the room photo", () => {
    expect(jutsuStatus("hologram", {}, false)).toBe("not recorded");
    expect(jutsuStatus("hologram", { hologram: { hands: 1 } }, false)).toBe("recorded, 1 hand");
    expect(readEngineStatus({ hologram: { samples: 30, hands: 1 } }, true)).toEqual({ gestures: { hologram: { hands: 1 } }, plate: true });
  });

  it("does not ask the fireball for the room photo", () => {
    expect(jutsuStatus("fireball", {}, false)).toBe("not recorded");
    expect(jutsuStatus("fireball", { fireball: { hands: 2 } }, false)).toBe("recorded, 2 hands");
  });
});

describe("readEngineStatus, combinations", () => {
  it("reads the number of steps of a combination", () => {
    expect(readEngineStatus({ fireball: { samples: 60, hands: 1, steps: 3 } }, true)).toEqual({ gestures: { fireball: { hands: 1, steps: 3 } }, plate: true });
  });

  it("leaves out one step and a step count that is not 2 or 3", () => {
    expect(readEngineStatus({ fireball: { samples: 20, hands: 1, steps: 1 } }, true)).toEqual({ gestures: { fireball: { hands: 1 } }, plate: true });
    expect(readEngineStatus({ fireball: { samples: 20, hands: 1, steps: 7 } }, true)).toEqual({ gestures: { fireball: { hands: 1 } }, plate: true });
    expect(readEngineStatus({ fireball: { samples: 20, hands: 1, steps: "3" } }, true)).toEqual({ gestures: { fireball: { hands: 1 } }, plate: true });
  });
});

describe("readEngineStatus", () => {
  it("reads the gestures and photo flag the engine stored, each under its own key", () => {
    expect(readEngineStatus({ crowVanish: { samples: 30, hands: 2 }, lightningBlade: { samples: 20, hands: 1 } }, true)).toEqual({
      gestures: { crowVanish: { hands: 2 }, lightningBlade: { hands: 1 } },
      plate: true,
    });
    expect(readEngineStatus({}, false)).toEqual({ gestures: {}, plate: false });
    expect(readEngineStatus({ substitution: { samples: 30, hands: 2 } }, true)).toEqual({ gestures: { substitution: { hands: 2 } }, plate: true });
    expect(readEngineStatus({ fireball: { samples: 30, hands: 1 } }, true)).toEqual({ gestures: { fireball: { hands: 1 } }, plate: true });
  });

  it("keeps each part unknown (null) when nothing usable is stored for it", () => {
    expect(readEngineStatus(undefined, undefined)).toEqual({ gestures: null, plate: null });
    expect(readEngineStatus("x", "yes")).toEqual({ gestures: null, plate: null });
    expect(readEngineStatus(undefined, true)).toEqual({ gestures: null, plate: true });
    expect(readEngineStatus({}, undefined)).toEqual({ gestures: {}, plate: null });
  });

  it("drops unknown jutsus and entries without a 1 or 2 hand count", () => {
    const raw = { rasengan: { hands: 2 }, shadowClones: { hands: 3 }, crowVanish: { hands: "2" }, lightningBlade: { hands: 2 } };
    expect(readEngineStatus(raw, true)).toEqual({ gestures: { lightningBlade: { hands: 2 } }, plate: true });
  });
});
