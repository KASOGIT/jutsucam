import { describe, expect, it } from "vitest";
import { createEffectController } from "../src/core/effectController";
import type { VanishState } from "../src/core/vanishStateMachine";

const run = (steps: [VanishState, number][]) => {
  const c = createEffectController();
  return steps.map(([s, t]) => c.update(s, t)).at(-1)!;
};

describe("effectController", () => {
  it("builds the genjutsu atmosphere over the charge and fades it out over the vanish", () => {
    expect(run([["CHARGING", 0], ["CHARGING", 500]]).atmosphere).toBeCloseTo(0.5);
    expect(run([["CHARGING", 0], ["CHARGING", 1400]]).atmosphere).toBe(1);
    const steps: [VanishState, number][] = [["CHARGING", 0], ["VANISH", 1000]];
    expect(run([...steps, ["VANISH", 2250]]).atmosphere).toBeCloseTo(0.5);
    expect(run([...steps, ["VANISH", 3500]]).atmosphere).toBe(0);
    expect(run([["VANISH", 0], ["VANISHED", 2500]]).atmosphere).toBe(0);
    expect(run([["VANISHED", 0], ["REAPPEAR", 100], ["REAPPEAR", 900]]).atmosphere).toBe(0);
    expect(run([["IDLE", 0]]).atmosphere).toBe(0);
  });

  it("runs the lightning over the first 800 ms of the vanish only", () => {
    const steps: [VanishState, number][] = [["CHARGING", 0], ["VANISH", 1000]];
    expect(run([...steps, ["VANISH", 1400]]).lightning).toBeCloseTo(0.5);
    expect(run([...steps, ["VANISH", 1799]]).lightning).toBeCloseTo(0.99875);
    expect(run([...steps, ["VANISH", 1800]]).lightning).toBeNull();
    expect(run([["CHARGING", 0], ["CHARGING", 1000]]).lightning).toBeNull();
    expect(run([["VANISHED", 0], ["REAPPEAR", 100]]).lightning).toBeNull();
  });

  it("keeps the Sharingan for the first 600 ms of the charge, then turns it into the Mangekyō by the end of the charge", () => {
    expect(run([["CHARGING", 0], ["CHARGING", 300]]).morph).toBe(0);
    expect(run([["CHARGING", 0], ["CHARGING", 600]]).morph).toBe(0);
    expect(run([["CHARGING", 0], ["CHARGING", 800]]).morph).toBeCloseTo(0.5);
    expect(run([["CHARGING", 0], ["CHARGING", 1000]]).morph).toBe(1);
    expect(run([["CHARGING", 0], ["CHARGING", 1400]]).morph).toBe(1);
  });

  it("keeps the Mangekyō through the vanish and brings it back on reappear", () => {
    expect(run([["CHARGING", 0], ["VANISH", 1000], ["VANISH", 2000]]).morph).toBe(1);
    expect(run([["VANISHED", 0], ["REAPPEAR", 100], ["REAPPEAR", 900]]).morph).toBe(1);
    expect(run([["REAPPEAR", 0], ["IDLE", 2000]]).morph).toBe(0);
  });

  it("flares for the first 300 ms of the vanish only", () => {
    const steps: [VanishState, number][] = [["CHARGING", 0], ["VANISH", 1000]];
    expect(run([...steps, ["VANISH", 1150]]).flare).toBeCloseTo(0.5);
    expect(run([...steps, ["VANISH", 1300]]).flare).toBe(0);
    expect(run([...steps, ["VANISH", 2000]]).flare).toBe(0);
    expect(run([["CHARGING", 0], ["CHARGING", 1000]]).flare).toBe(0);
    expect(run([["VANISHED", 0], ["REAPPEAR", 100]]).flare).toBe(0);
  });

  it("runs no extra model and shows nothing in IDLE", () => {
    expect(run([["IDLE", 0]])).toEqual({ face: false, segmenter: false, glow: 0, vanish: 0, sinceVanishMs: null, morph: 0, flare: 0, atmosphere: 0, lightning: null });
  });

  it("runs the face model in CHARGING and ramps the glow over 1000 ms", () => {
    expect(run([["IDLE", 0], ["CHARGING", 100]])).toEqual({ face: true, segmenter: false, glow: 0, vanish: 0, sinceVanishMs: null, morph: 0, flare: 0, atmosphere: 0, lightning: null });
    expect(run([["IDLE", 0], ["CHARGING", 100], ["CHARGING", 600]]).glow).toBeCloseTo(0.5);
    expect(run([["CHARGING", 0], ["CHARGING", 1000]]).glow).toBe(1);
  });

  it("clamps the glow at 1 past 1000 ms", () => {
    expect(run([["CHARGING", 0], ["CHARGING", 1400]]).glow).toBe(1);
  });

  it("runs the segmenter and the face model in VANISH, ramps vanish over 2500 ms, and fades the glow out with the body", () => {
    const steps: [VanishState, number][] = [["CHARGING", 0], ["VANISH", 1000]];
    expect(run(steps)).toEqual({ face: true, segmenter: true, glow: 1, vanish: 0, sinceVanishMs: 0, morph: 1, flare: 1, atmosphere: 1, lightning: 0 });
    const half = run([...steps, ["VANISH", 2250]]);
    expect(half.vanish).toBeCloseTo(0.5);
    expect(half.glow).toBeCloseTo(0.5);
    expect(run([...steps, ["VANISH", 3500]])).toEqual({ face: true, segmenter: true, glow: 0, vanish: 1, sinceVanishMs: 2500, morph: 1, flare: 0, atmosphere: 0, lightning: null });
  });

  it("shows the plate in VANISHED with no model running", () => {
    expect(run([["VANISH", 0], ["VANISHED", 2500]])).toEqual({ face: false, segmenter: false, glow: 0, vanish: 1, sinceVanishMs: 2500, morph: 1, flare: 0, atmosphere: 0, lightning: null });
  });

  it("runs the segmenter and the face model in REAPPEAR, brings vanish back from 1 to 0 over 2000 ms, and the glow back with the body", () => {
    const steps: [VanishState, number][] = [["VANISHED", 0], ["REAPPEAR", 5000]];
    expect(run(steps)).toEqual({ face: true, segmenter: true, glow: 0, vanish: 1, sinceVanishMs: null, morph: 1, flare: 0, atmosphere: 0, lightning: null });
    expect(run([...steps, ["REAPPEAR", 6500]]).vanish).toBeCloseTo(0.25);
    expect(run([...steps, ["REAPPEAR", 6500]]).glow).toBeCloseTo(0.75);
    expect(run([...steps, ["REAPPEAR", 9000]]).glow).toBe(1);
    expect(run([...steps, ["REAPPEAR", 7000]]).vanish).toBe(0);
    expect(run([...steps, ["REAPPEAR", 9000]]).vanish).toBe(0);
  });

  it("counts the ms since VANISH began, through VANISH and VANISHED, for the feathers", () => {
    expect(run([["CHARGING", 0], ["VANISH", 1000], ["VANISH", 2000]]).sinceVanishMs).toBe(1000);
    expect(run([["VANISH", 0], ["VANISHED", 2500], ["VANISHED", 3000]]).sinceVanishMs).toBe(3000);
    expect(run([["VANISH", 0], ["VANISHED", 2500], ["REAPPEAR", 6000]]).sinceVanishMs).toBeNull();
    expect(run([["VANISH", 0], ["VANISHED", 2500], ["IDLE", 6000]]).sinceVanishMs).toBeNull();
  });

  it("restarts the feather clock on the next VANISH", () => {
    const steps: [VanishState, number][] = [["VANISH", 0], ["VANISHED", 2500], ["REAPPEAR", 6000], ["IDLE", 8000], ["CHARGING", 9000], ["VANISH", 10000], ["VANISH", 10400]];
    expect(run(steps).sinceVanishMs).toBe(400);
  });

  it("has no feather clock in a VANISHED never entered through VANISH", () => {
    expect(run([["VANISHED", 0], ["VANISHED", 500]]).sinceVanishMs).toBeNull();
  });

  it("restarts a ramp when its state is entered again", () => {
    expect(
      run([["CHARGING", 0], ["CHARGING", 800], ["IDLE", 900], ["CHARGING", 2000], ["CHARGING", 2250]]).glow,
    ).toBeCloseTo(0.25);
  });

  it("restarts the vanish ramp on a second cycle", () => {
    const cycle: [VanishState, number][] = [["VANISH", 0], ["VANISHED", 2500], ["REAPPEAR", 6000], ["IDLE", 8000], ["CHARGING", 9000]];
    expect(run([...cycle, ["VANISH", 10000], ["VANISH", 11250]]).vanish).toBeCloseTo(0.5);
  });

  it("shares no state between controllers", () => {
    const a = createEffectController();
    a.update("CHARGING", 0);
    a.update("CHARGING", 900);
    const b = createEffectController();
    expect(b.update("CHARGING", 900).glow).toBe(0);
  });
});
