import { describe, expect, it } from "vitest";
import { activeJutsu } from "../src/core/clones";
import { createGestureDetector, pickSeal } from "../src/core/gesture";
import type { JutsuId } from "../src/core/settings";
import { createVanishStateMachine, type VanishState } from "../src/core/vanishStateMachine";

const detector = () => createGestureDetector({ enter: 0.25, hold: 0.35, graceMs: 400, stepGapMs: 1500 });

describe("createGestureDetector", () => {
  it("enters a one-step gesture at 0.25 or closer, never at Infinity", () => {
    expect(detector().update({ shadowClones: [0.25] }, 0)).toBe("shadowClones");
    expect(detector().update({ shadowClones: [0.26] }, 0)).toBeNull();
    expect(detector().update({ shadowClones: [Infinity], lightningBlade: [Infinity] }, 0)).toBeNull();
    expect(detector().update({}, 0)).toBeNull();
  });

  it("detects a recorded crow vanish gesture", () => {
    expect(detector().update({ crowVanish: [0.1], shadowClones: [0.2] }, 0)).toBe("crowVanish");
  });

  it("enters the closest of two gestures under the threshold", () => {
    expect(detector().update({ shadowClones: [0.2], lightningBlade: [0.1] }, 0)).toBe("lightningBlade");
  });

  it("holds the gesture up to 0.35 and through misses or skipped runs for 400 ms", () => {
    const d = detector();
    d.update({ shadowClones: [0.1] }, 0);
    expect(d.update({ shadowClones: [0.35] }, 100)).toBe("shadowClones");
    expect(d.update({ shadowClones: [0.5] }, 300)).toBe("shadowClones");
    expect(d.update(null, 500)).toBe("shadowClones");
    expect(d.update(null, 501)).toBeNull();
  });

  it("keeps the held gesture while it holds even if another comes closer", () => {
    const d = detector();
    d.update({ shadowClones: [0.2], lightningBlade: [0.3] }, 0);
    expect(d.update({ shadowClones: [0.3], lightningBlade: [0.05] }, 100)).toBe("shadowClones");
  });

  it("can switch to another gesture once the held one is gone", () => {
    const d = detector();
    d.update({ shadowClones: [0.1] }, 0);
    d.update({ shadowClones: [0.9] }, 100);
    expect(d.update({ shadowClones: [0.9], lightningBlade: [0.1] }, 600)).toBe("lightningBlade");
  });

  describe("combinations", () => {
    // Three steps: open hand, turned hand, fist. Each list gives the live distance to every step.
    const open = { fireball: [0.1, 0.9, 0.9] };
    const turned = { fireball: [0.9, 0.1, 0.9] };
    const fist = { fireball: [0.9, 0.9, 0.1] };
    const none = { fireball: [0.9, 0.9, 0.9] };

    it("fires once the steps are made in order", () => {
      const d = detector();
      expect(d.update(open, 0)).toBeNull();
      expect(d.update(turned, 500)).toBeNull();
      expect(d.update(fist, 1000)).toBe("fireball");
    });

    it("then holds the last step like a one-step gesture", () => {
      const d = detector();
      d.update(open, 0);
      d.update(turned, 500);
      d.update(fist, 1000);
      expect(d.update({ fireball: [0.9, 0.9, 0.3] }, 1100)).toBe("fireball");
      expect(d.update(null, 1500)).toBe("fireball");
      expect(d.update(none, 1501)).toBeNull();
    });

    it("ignores the steps made in the wrong order", () => {
      const d = detector();
      expect(d.update(fist, 0)).toBeNull();
      expect(d.update(turned, 300)).toBeNull();
      expect(d.update(open, 600)).toBeNull();
    });

    it("ignores the last step made alone", () => {
      expect(detector().update(fist, 0)).toBeNull();
    });

    it("forgets the combination after 1.5 s without the next step", () => {
      const d = detector();
      d.update(open, 0);
      d.update(none, 100);
      expect(d.update(turned, 1601)).toBeNull();
      expect(d.update(fist, 1700)).toBeNull();
    });

    it("starts the 1.5 s only once the step is left, however long it is held", () => {
      const d = detector();
      for (let t = 0; t <= 3000; t += 500) d.update(open, t);
      expect(d.update(turned, 4000)).toBeNull();
      expect(d.update(fist, 5000)).toBe("fireball");
    });

    it("fires when the whole combination is made again after a miss", () => {
      const d = detector();
      d.update(open, 0);
      d.update(fist, 300);
      expect(d.update(open, 600)).toBeNull();
      expect(d.update(turned, 900)).toBeNull();
      expect(d.update(fist, 1200)).toBe("fireball");
    });

    it("needs the whole combination again once released", () => {
      const d = detector();
      d.update(open, 0);
      d.update(turned, 500);
      d.update(fist, 1000);
      d.update(none, 1100);
      expect(d.update(none, 1600)).toBeNull();
      expect(d.update(fist, 1700)).toBeNull();
    });

    it("beats a one-step gesture that is its last step, even a little further", () => {
      const d = detector();
      d.update({ shadowClones: [0.9], hologram: [0.1, 0.9] }, 0);
      expect(d.update({ shadowClones: [0.08], hologram: [0.9, 0.09] }, 500)).toBe("hologram");
    });

    it("leaves its last step made alone to the one-step gesture", () => {
      expect(detector().update({ shadowClones: [0.09], hologram: [0.9, 0.08] }, 0)).toBe("shadowClones");
    });

    it("still enters a one-step gesture while a combination is under way", () => {
      const d = detector();
      d.update({ ...open, shadowClones: [0.9] }, 0);
      expect(d.update({ ...none, shadowClones: [0.1] }, 300)).toBe("shadowClones");
    });
  });
});

describe("pickSeal", () => {
  it("in IDLE picks the recorded gesture, else the seal's crow vanish", () => {
    expect(pickSeal("IDLE", "crowVanish", false, "shadowClones", false)).toEqual({ candidate: "shadowClones", sealed: true });
    expect(pickSeal("IDLE", "crowVanish", true, null, false)).toEqual({ candidate: "crowVanish", sealed: true });
    expect(pickSeal("IDLE", "crowVanish", true, "lightningBlade", false)).toEqual({ candidate: "lightningBlade", sealed: true });
    expect(pickSeal("IDLE", "crowVanish", false, null, false)).toEqual({ candidate: null, sealed: false });
  });

  it("ignores the seal once crow vanish has its own gesture, in IDLE and during an effect", () => {
    expect(pickSeal("IDLE", "crowVanish", true, null, true)).toEqual({ candidate: null, sealed: false });
    expect(pickSeal("IDLE", "crowVanish", true, "crowVanish", true)).toEqual({ candidate: "crowVanish", sealed: true });
    expect(pickSeal("CHARGING", "crowVanish", true, null, true)).toEqual({ candidate: null, sealed: false });
    expect(pickSeal("VANISHED", "crowVanish", true, null, true)).toEqual({ candidate: null, sealed: false });
    expect(pickSeal("VANISHED", "crowVanish", false, "crowVanish", true)).toEqual({ candidate: null, sealed: true });
  });

  it("while charging counts only what starts the jutsu being charged", () => {
    expect(pickSeal("CHARGING", "fireball", false, "fireball", false)).toEqual({ candidate: null, sealed: true });
    expect(pickSeal("CHARGING", "fireball", false, "hologram", false)).toEqual({ candidate: null, sealed: false });
    expect(pickSeal("CHARGING", "fireball", true, null, false)).toEqual({ candidate: null, sealed: false });
    expect(pickSeal("CHARGING", "crowVanish", true, null, false)).toEqual({ candidate: null, sealed: true });
    expect(pickSeal("CHARGING", "crowVanish", false, "hologram", false)).toEqual({ candidate: null, sealed: false });
  });

  it("once the effect runs any gesture or the seal counts", () => {
    for (const state of ["VANISH", "VANISHED", "REAPPEAR"] as const) {
      expect(pickSeal(state, "fireball", true, null, false)).toEqual({ candidate: null, sealed: true });
      expect(pickSeal(state, "fireball", false, "shadowClones", false)).toEqual({ candidate: null, sealed: true });
      expect(pickSeal(state, "fireball", false, null, false)).toEqual({ candidate: null, sealed: false });
    }
  });
});

// Fireball is pose A alone, hologram is A then B: the frame loop at 30 fps, as the worker runs it.
describe("a combination whose first step is another jutsu's gesture", () => {
  function play(aMs: number, gapMs: number) {
    const d = createGestureDetector({ enter: 0.25, hold: 0.35, graceMs: 500, stepGapMs: 1500 });
    const machine = createVanishStateMachine({ canArm: () => true });
    let state: VanishState = "IDLE";
    let candidate: JutsuId | null = null;
    let latched: JutsuId = "crowVanish";
    for (let t = 0; t < 6000; t += 33) {
      const a = t < aMs ? 0.05 : 0.9;
      const b = t >= aMs + gapMs ? 0.05 : 0.9;
      const pick = pickSeal(state, latched, false, d.update({ fireball: [a], hologram: [a, b] }, t), false);
      const stable = state !== "IDLE" || pick.candidate === candidate;
      if (state === "IDLE") candidate = pick.candidate;
      const next = machine.update(pick.sealed && stable, t);
      latched = activeJutsu(latched, state, candidate ?? latched);
      if (next === "VANISH") return latched;
      state = next;
    }
    return null;
  }

  it("starts the combination when the next step follows", () => {
    expect(play(300, 200)).toBe("hologram");
    expect(play(500, 0)).toBe("hologram");
    expect(play(500, 1000)).toBe("hologram");
  });

  it("starts the other jutsu when the first step is held", () => {
    expect(play(3000, 0)).toBe("fireball");
  });
});
