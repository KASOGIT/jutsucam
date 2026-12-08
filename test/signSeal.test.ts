import { describe, expect, it } from "vitest";
import { createSignSealDetector } from "../src/core/signSeal";
import { TIGER_CLASS } from "../src/core/yolox";

const tiger = (score: number) => ({ classId: TIGER_CLASS, score });
const other = (score: number) => ({ classId: 12, score });

describe("signSealDetector", () => {
  it("enters only at a Tiger score of 0.5 or more", () => {
    const d = createSignSealDetector();
    expect(d.update(tiger(0.49), 0)).toBe(false);
    expect(d.update(tiger(0.5), 100)).toBe(true);
  });

  it("ignores other signs, whatever their score", () => {
    expect(createSignSealDetector().update(other(0.99), 0)).toBe(false);
  });

  it("keeps the seal while the Tiger score stays at 0.3 or more", () => {
    const d = createSignSealDetector();
    d.update(tiger(0.9), 0);
    expect(d.update(tiger(0.3), 100)).toBe(true);
    expect(d.update(tiger(0.31), 600)).toBe(true);
  });

  it("holds the seal through misses up to 250 ms after the last Tiger sample", () => {
    const d = createSignSealDetector();
    d.update(tiger(0.9), 0);
    expect(d.update(tiger(0.1), 100)).toBe(true);
    expect(d.update(other(0.8), 250)).toBe(true);
    expect(d.update(tiger(0.1), 251)).toBe(false);
  });

  it("keeps its value on frames where the model did not run", () => {
    const d = createSignSealDetector();
    d.update(tiger(0.9), 0);
    expect(d.update(null, 200)).toBe(true);
    expect(d.update(null, 251)).toBe(false);
  });

  it("does not hold a seal it never entered", () => {
    const d = createSignSealDetector();
    d.update(tiger(0.4), 0);
    expect(d.update(tiger(0.4), 100)).toBe(false);
  });

  it("refreshes the grace on a held sample between 0.3 and 0.5", () => {
    const d = createSignSealDetector();
    d.update(tiger(0.9), 0);
    d.update(tiger(0.4), 200);
    expect(d.update(null, 400)).toBe(true);
  });

  it("needs 0.5 again to re-enter once the grace has expired", () => {
    const d = createSignSealDetector();
    d.update(tiger(0.9), 0);
    expect(d.update(null, 300)).toBe(false);
    expect(d.update(tiger(0.4), 350)).toBe(false);
  });
});
