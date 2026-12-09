import { describe, expect, it } from "vitest";
import { createGestureDetector, pickSeal } from "../src/core/gesture";

const detector = () => createGestureDetector({ enter: 0.25, hold: 0.35, graceMs: 400 });

describe("createGestureDetector", () => {
  it("enters a gesture at 0.25 or closer, never at Infinity", () => {
    expect(detector().update({ shadowClones: 0.25 }, 0)).toBe("shadowClones");
    expect(detector().update({ shadowClones: 0.26 }, 0)).toBeNull();
    expect(detector().update({ shadowClones: Infinity, lightningBlade: Infinity }, 0)).toBeNull();
    expect(detector().update({}, 0)).toBeNull();
  });

  it("detects a recorded crow vanish gesture", () => {
    expect(detector().update({ crowVanish: 0.1, shadowClones: 0.2 }, 0)).toBe("crowVanish");
  });

  it("enters the closest of two gestures under the threshold", () => {
    expect(detector().update({ shadowClones: 0.2, lightningBlade: 0.1 }, 0)).toBe("lightningBlade");
  });

  it("holds the gesture up to 0.35 and through misses or skipped runs for 400 ms", () => {
    const d = detector();
    d.update({ shadowClones: 0.1 }, 0);
    expect(d.update({ shadowClones: 0.35 }, 100)).toBe("shadowClones");
    expect(d.update({ shadowClones: 0.5 }, 300)).toBe("shadowClones");
    expect(d.update(null, 500)).toBe("shadowClones");
    expect(d.update(null, 501)).toBeNull();
  });

  it("keeps the held gesture while it holds even if another comes closer", () => {
    const d = detector();
    d.update({ shadowClones: 0.2, lightningBlade: 0.3 }, 0);
    expect(d.update({ shadowClones: 0.3, lightningBlade: 0.05 }, 100)).toBe("shadowClones");
  });

  it("can switch to another gesture once the held one is gone", () => {
    const d = detector();
    d.update({ shadowClones: 0.1 }, 0);
    d.update({ shadowClones: 0.9 }, 100);
    expect(d.update({ shadowClones: 0.9, lightningBlade: 0.1 }, 600)).toBe("lightningBlade");
  });
});

describe("pickSeal", () => {
  it("in IDLE picks the recorded gesture, else the seal's crow vanish", () => {
    expect(pickSeal("IDLE", false, "shadowClones", false)).toEqual({ candidate: "shadowClones", sealed: true });
    expect(pickSeal("IDLE", true, null, false)).toEqual({ candidate: "crowVanish", sealed: true });
    expect(pickSeal("IDLE", true, "lightningBlade", false)).toEqual({ candidate: "lightningBlade", sealed: true });
    expect(pickSeal("IDLE", false, null, false)).toEqual({ candidate: null, sealed: false });
  });

  it("ignores the seal once crow vanish has its own gesture, in IDLE and during an effect", () => {
    expect(pickSeal("IDLE", true, null, true)).toEqual({ candidate: null, sealed: false });
    expect(pickSeal("IDLE", true, "crowVanish", true)).toEqual({ candidate: "crowVanish", sealed: true });
    expect(pickSeal("VANISHED", true, null, true)).toEqual({ candidate: null, sealed: false });
    expect(pickSeal("VANISHED", false, "crowVanish", true)).toEqual({ candidate: null, sealed: true });
  });

  it("during an effect any gesture or the seal counts", () => {
    for (const state of ["CHARGING", "VANISH", "VANISHED", "REAPPEAR"] as const) {
      expect(pickSeal(state, true, null, false)).toEqual({ candidate: null, sealed: true });
      expect(pickSeal(state, false, "shadowClones", false)).toEqual({ candidate: null, sealed: true });
      expect(pickSeal(state, false, null, false)).toEqual({ candidate: null, sealed: false });
    }
  });
});
