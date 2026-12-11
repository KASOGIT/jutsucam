import { describe, expect, it } from "vitest";
import { crowSoundPlan, SOUND_WINDOW_S } from "../src/core/crowSound";

const at = (v: number) => () => v;

describe("crowSoundPlan", () => {
  it("plays 4 caws and 14 flaps over 2.5 s for the vanish, 2 caws and 10 flaps over 2 s for the reappear", () => {
    const count = (cue: "vanish" | "reappear", kind: string) => crowSoundPlan(cue, Math.random).filter((e) => e.kind === kind).length;
    expect([count("vanish", "caw"), count("vanish", "flap")]).toEqual([4, 14]);
    expect([count("reappear", "caw"), count("reappear", "flap")]).toEqual([2, 10]);
    expect(SOUND_WINDOW_S).toEqual({ vanish: 2.5, reappear: 2, clones: 0.5, clonesPop: 0.5, blade: 1.5, bladeEnd: 0.4, substitution: 0.8, substitutionEnd: 0.5, fireballCharge: 1, fireball: 2.5, fireballEnd: 0.5, hologram: 0.8, hologramEnd: 0.3, dustCubeCharge: 1, dustCube: 2.5, dustCubeEnd: 1.6, vortexCharge: 1, vortex: 2.5, vortexEnd: 2, reaperCharge: 1, reaper: 2.5, reaperEnd: 2 });
  });

  it("gives caws 0.25 to 0.4 s, 600 to 900 Hz and gain 0.3 to 0.45", () => {
    const [low] = crowSoundPlan("vanish", at(0)).filter((e) => e.kind === "caw");
    expect([low.duration, low.pitch, low.gain]).toEqual([0.25, 600, 0.3]);
    const [high] = crowSoundPlan("vanish", at(0.999999)).filter((e) => e.kind === "caw");
    expect(high.duration).toBeCloseTo(0.4, 4);
    expect(high.pitch).toBeCloseTo(900, 2);
    expect(high.gain).toBeCloseTo(0.45, 4);
  });

  it("gives flaps 0.12 s and gain 0.15 to 0.25", () => {
    const [low] = crowSoundPlan("vanish", at(0)).filter((e) => e.kind === "flap");
    expect([low.duration, low.gain]).toEqual([0.12, 0.15]);
    const [high] = crowSoundPlan("vanish", at(0.999999)).filter((e) => e.kind === "flap");
    expect(high.gain).toBeCloseTo(0.25, 4);
  });

  it("ends every sound inside its window and starts none before 0", () => {
    for (const cue of ["vanish", "reappear"] as const) {
      for (const r of [0, 0.5, 0.999999]) {
        for (const e of crowSoundPlan(cue, at(r))) {
          expect(e.at).toBeGreaterThanOrEqual(0);
          expect(e.at + e.duration).toBeLessThanOrEqual(SOUND_WINDOW_S[cue]);
        }
      }
    }
  });

  it("lists the events in time order", () => {
    const plan = crowSoundPlan("vanish", Math.random);
    expect(plan.map((e) => e.at)).toEqual([...plan.map((e) => e.at)].sort((a, b) => a - b));
  });
});

describe("clone smoke poof", () => {
  it("is one low noise burst of 0.35 s at the cue, for the appear and the pop", () => {
    for (const cue of ["clones", "clonesPop"] as const) {
      expect(crowSoundPlan(cue, Math.random)).toEqual([{ at: 0, kind: "flap", duration: 0.35, pitch: 0, gain: 0.6 }]);
    }
  });
});

describe("substitution", () => {
  const poof = { at: 0, kind: "flap", duration: 0.35, pitch: 0, gain: 0.6 };
  it("poofs, then knocks wood at 0.55 s and softer at 0.7 s as the log lands and bounces", () => {
    expect(crowSoundPlan("substitution", Math.random)).toEqual([
      poof,
      { at: 0.55, kind: "knock", duration: 0.08, pitch: 0, gain: 0.6 },
      { at: 0.7, kind: "knock", duration: 0.08, pitch: 0, gain: 0.3 },
    ]);
  });

  it("only poofs on the return", () => {
    expect(crowSoundPlan("substitutionEnd", Math.random)).toEqual([poof]);
  });
});

describe("hologram", () => {
  it("forms on one quiet hum, with no static", () => {
    expect(crowSoundPlan("hologram", Math.random)).toEqual([{ at: 0, kind: "rumble", duration: 0.8, pitch: 0, gain: 0.2 }]);
  });

  it("ends on a short, quieter hum, with no static", () => {
    expect(crowSoundPlan("hologramEnd", Math.random)).toEqual([{ at: 0, kind: "rumble", duration: 0.3, pitch: 0, gain: 0.15 }]);
  });
});

describe("dust cube", () => {
  const sorted = (plan: { at: number }[]) => expect(plan.map((e) => e.at)).toEqual([...plan.map((e) => e.at)].sort((a, b) => a - b));

  it("charges with a rising energy tone", () => {
    expect(crowSoundPlan("dustCubeCharge", Math.random)).toEqual([{ at: 0, kind: "charge", duration: 1, pitch: 110, gain: 0.35 }]);
  });

  it("keeps growing as the cube flies, a light flash at 0.6 s (no boom), then hisses to dust, with no crackle", () => {
    const plan = crowSoundPlan("dustCube", Math.random);
    expect(plan).toEqual([
      { at: 0, kind: "charge", duration: 0.6, pitch: 220, gain: 0.45 },
      { at: 0.6, kind: "flash", duration: 0.5, pitch: 0, gain: 0.7 },
      { at: 0.9, kind: "flap", duration: 1.4, pitch: 0, gain: 0.25 },
    ]);
  });

  it("grows as the cube reforms, then puffs and breaks into ringing glass with dust, with no crackle", () => {
    for (const r of [0, 0.5, 0.999]) {
      const plan = crowSoundPlan("dustCubeEnd", () => r);
      expect(plan.filter((e) => e.kind === "charge")).toEqual([{ at: 0, kind: "charge", duration: 0.6, pitch: 165, gain: 0.3 }]);
      expect(plan.filter((e) => e.kind === "flap")).toEqual([
        { at: 0.6, kind: "flap", duration: 0.35, pitch: 0, gain: 0.6 },
        { at: 0.75, kind: "flap", duration: 0.8, pitch: 0, gain: 0.25 },
      ]);
      expect(plan.filter((e) => e.kind !== "charge" && e.kind !== "flap" && e.kind !== "glass")).toEqual([]);
      const glass = plan.filter((e) => e.kind === "glass");
      expect(glass).toHaveLength(16);
      for (const e of glass) {
        expect(e.at).toBeGreaterThanOrEqual(0.6);
        expect(e.at + e.duration).toBeLessThanOrEqual(1.5);
        expect(e.duration).toBeGreaterThanOrEqual(0.3);
        expect(e.duration).toBeLessThanOrEqual(0.6);
        expect(e.pitch).toBeGreaterThanOrEqual(1800);
        expect(e.pitch).toBeLessThanOrEqual(4800);
      }
      sorted(plan);
    }
  });
});

describe("vortex vanish", () => {
  it("swells low through the charge", () => {
    expect(crowSoundPlan("vortexCharge", Math.random)).toEqual([{ at: 0, kind: "charge", duration: 1, pitch: 80, gain: 0.3 }]);
  });

  it("swells as the person is sucked in, then a soft whoosh as the dot closes at 1.2 s", () => {
    expect(crowSoundPlan("vortex", Math.random)).toEqual([
      { at: 0, kind: "charge", duration: 1.2, pitch: 160, gain: 0.45 },
      { at: 1.2, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 },
    ]);
  });

  it("whooshes as the dot opens, then swells as the person unfolds", () => {
    expect(crowSoundPlan("vortexEnd", Math.random)).toEqual([
      { at: 0, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 },
      { at: 0.3, kind: "charge", duration: 1, pitch: 160, gain: 0.4 },
    ]);
  });
});

describe("reaper seal", () => {
  it("rumbles low through the charge", () => {
    expect(crowSoundPlan("reaperCharge", Math.random)).toEqual([{ at: 0, kind: "rumble", duration: 1, pitch: 0, gain: 0.3 }]);
  });

  it("rumbles as the ghost comes, swells as the soul is pulled from 1 s, a whoosh as it is taken at 1.9 s", () => {
    expect(crowSoundPlan("reaper", Math.random)).toEqual([
      { at: 0, kind: "rumble", duration: 0.6, pitch: 0, gain: 0.4 },
      { at: 1, kind: "charge", duration: 0.9, pitch: 120, gain: 0.4 },
      { at: 1.9, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 },
    ]);
  });

  it("swells as the ghost returns, a whoosh with the burst at 1.2 s", () => {
    expect(crowSoundPlan("reaperEnd", Math.random)).toEqual([
      { at: 0, kind: "charge", duration: 0.6, pitch: 90, gain: 0.3 },
      { at: 1.2, kind: "flap", duration: 0.3, pitch: 0, gain: 0.5 },
    ]);
  });
});

describe("fireball", () => {
  it("rumbles low through the 1 s charge", () => {
    expect(crowSoundPlan("fireballCharge", Math.random)).toEqual([{ at: 0, kind: "rumble", duration: 1, pitch: 0, gain: 0.5 }]);
  });

  it("roars with the jet, whooshes as the ball leaves, booms as it bursts", () => {
    expect(crowSoundPlan("fireball", at(0.5)).filter((e) => e.kind === "flap")).toEqual([
      { at: 0, kind: "flap", duration: 0.8, pitch: 0, gain: 0.5 },
      { at: 0.8, kind: "flap", duration: 0.6, pitch: 0, gain: 0.4 },
      { at: 1.4, kind: "flap", duration: 1, pitch: 0, gain: 0.9 },
    ]);
  });

  it("crackles 20 times through the burst, 1.4 to 2.5 s, in time order", () => {
    for (const r of [0, 0.5, 0.999999]) {
      const plan = crowSoundPlan("fireball", at(r));
      const crackles = plan.filter((e) => e.kind === "crackle");
      expect(crackles).toHaveLength(20);
      expect(plan).toHaveLength(23);
      for (const e of crackles) expect(e.at).toBeGreaterThanOrEqual(1.4);
      for (const e of plan) expect(e.at + e.duration).toBeLessThanOrEqual(2.5);
    }
    const plan = crowSoundPlan("fireball", Math.random);
    expect(plan.map((e) => e.at)).toEqual([...plan.map((e) => e.at)].sort((a, b) => a - b));
  });

  it("only poofs at the end", () => {
    expect(crowSoundPlan("fireballEnd", Math.random)).toEqual([{ at: 0, kind: "flap", duration: 0.35, pitch: 0, gain: 0.6 }]);
  });
});

describe("lightning blade crackle", () => {
  it("is 30 short high bursts over 1.5 s when it ignites", () => {
    let seed = 11;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const plan = crowSoundPlan("blade", rand);
    expect(plan).toHaveLength(30);
    for (const e of plan) {
      expect(e.kind).toBe("crackle");
      expect(e.at).toBeGreaterThanOrEqual(0);
      expect(e.at + e.duration).toBeLessThanOrEqual(1.5);
      expect(e.duration).toBeGreaterThanOrEqual(0.02);
      expect(e.duration).toBeLessThanOrEqual(0.06);
      expect(e.gain).toBeGreaterThanOrEqual(0.2);
      expect(e.gain).toBeLessThanOrEqual(0.4);
    }
    expect(plan.map((e) => e.at)).toEqual([...plan.map((e) => e.at)].sort((a, b) => a - b));
  });

  it("is one 0.4 s crackle when it ends", () => {
    expect(crowSoundPlan("bladeEnd", Math.random)).toEqual([{ at: 0, kind: "crackle", duration: 0.4, pitch: 0, gain: 0.5 }]);
  });
});
