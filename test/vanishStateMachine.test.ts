import { describe, expect, it } from "vitest";
import { createVanishStateMachine } from "../src/core/vanishStateMachine";

const withPlate = () => createVanishStateMachine({ hasPlate: () => true });

// Reach a state with the seal held from t=0: CHARGING at 150, VANISH at 1150, VANISHED at 3650.
function toVanished() {
  const sm = withPlate();
  sm.update(true, 0);
  sm.update(true, 150);
  sm.update(true, 1150);
  sm.update(true, 3650);
  return sm;
}

describe("vanishStateMachine", () => {
  it("stays IDLE without a plate", () => {
    const sm = createVanishStateMachine({ hasPlate: () => false });
    for (let t = 0; t <= 5000; t += 10) expect(sm.update(true, t)).toBe("IDLE");
  });

  it("enters CHARGING after the seal is held 150 ms, not 149", () => {
    const sm = withPlate();
    expect(sm.update(true, 0)).toBe("IDLE");
    expect(sm.update(true, 149)).toBe("IDLE");
    expect(sm.update(true, 150)).toBe("CHARGING");
  });

  it("restarts the 150 ms hold when the seal drops in IDLE", () => {
    const sm = withPlate();
    sm.update(true, 0);
    sm.update(false, 100);
    sm.update(true, 120);
    expect(sm.update(true, 269)).toBe("IDLE");
    expect(sm.update(true, 270)).toBe("CHARGING");
  });

  it("returns from CHARGING to IDLE when the seal is lost more than 250 ms", () => {
    const sm = withPlate();
    sm.update(true, 0);
    sm.update(true, 150);
    sm.update(false, 300);
    expect(sm.update(false, 500)).toBe("CHARGING");
    expect(sm.update(false, 550)).toBe("CHARGING");
    expect(sm.update(false, 551)).toBe("IDLE");
  });

  it("reaches VANISH after 1000 ms in CHARGING", () => {
    const sm = withPlate();
    sm.update(true, 0);
    sm.update(true, 150);
    expect(sm.update(true, 1149)).toBe("CHARGING");
    expect(sm.update(true, 1150)).toBe("VANISH");
  });

  it("ignores the seal during VANISH and reaches VANISHED at 2500 ms", () => {
    const sm = withPlate();
    sm.update(true, 0);
    sm.update(true, 150);
    sm.update(true, 1150);
    expect(sm.update(false, 1200)).toBe("VANISH");
    expect(sm.update(true, 1300)).toBe("VANISH");
    expect(sm.update(false, 2000)).toBe("VANISH");
    expect(sm.update(true, 3649)).toBe("VANISH");
    expect(sm.update(true, 3650)).toBe("VANISHED");
  });

  it("never reappears while the seal stays held from the vanish", () => {
    const sm = toVanished();
    for (let t = 3660; t <= 10000; t += 10) expect(sm.update(true, t)).toBe("VANISHED");
  });

  it("reappears after a release and a 1000 ms hold", () => {
    const sm = toVanished();
    sm.update(false, 3700);
    sm.update(true, 3800);
    expect(sm.update(true, 4799)).toBe("VANISHED");
    expect(sm.update(true, 4800)).toBe("REAPPEAR");
  });

  it("restarts the reappear hold when the seal drops", () => {
    const sm = toVanished();
    sm.update(false, 3700);
    sm.update(true, 3800);
    sm.update(false, 4000);
    sm.update(true, 4100);
    expect(sm.update(true, 5099)).toBe("VANISHED");
    expect(sm.update(true, 5100)).toBe("REAPPEAR");
  });

  it("returns to IDLE 2000 ms after REAPPEAR and re-arms only after a release", () => {
    const sm = toVanished();
    sm.update(false, 3700);
    sm.update(true, 3800);
    sm.update(true, 4800);
    expect(sm.update(true, 6799)).toBe("REAPPEAR");
    expect(sm.update(true, 6800)).toBe("IDLE");
    expect(sm.update(true, 7500)).toBe("IDLE");
    sm.update(false, 7600);
    sm.update(true, 7700);
    expect(sm.update(true, 7850)).toBe("CHARGING");
  });

  it("restarts the 250 ms loss window after a flicker in CHARGING", () => {
    const sm = withPlate();
    sm.update(true, 0);
    sm.update(true, 150);
    sm.update(false, 300);
    sm.update(true, 500);
    sm.update(false, 520);
    expect(sm.update(false, 770)).toBe("CHARGING");
    expect(sm.update(false, 771)).toBe("IDLE");
  });

  it("vanishes on the first seal frame after 1000 ms when the seal was briefly lost at the mark", () => {
    const sm = withPlate();
    sm.update(true, 0);
    sm.update(true, 150);
    expect(sm.update(false, 1150)).toBe("CHARGING");
    expect(sm.update(true, 1200)).toBe("VANISH");
  });

  it("does not count a release made during VANISH towards reappearing", () => {
    const sm = withPlate();
    sm.update(true, 0);
    sm.update(true, 150);
    sm.update(true, 1150);
    sm.update(false, 1200);
    sm.update(true, 3600);
    expect(sm.update(true, 3650)).toBe("VANISHED");
    expect(sm.update(true, 4650)).toBe("VANISHED");
  });
});
