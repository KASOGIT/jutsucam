import { describe, expect, it } from "vitest";
import { PUFF_MS, puffFrame, SMOKE_FRAME, spawnPuff } from "../src/core/smoke";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("smoke puff", () => {
  const puff = spawnPuff(500, 300, 100, seeded(7));
  const dist = (f: { x: number; y: number }) => Math.hypot(f.x - 500, f.y - 300);

  it("spawns 24 particles, lasting 700 ms in atlas cell 14", () => {
    expect(puff).toHaveLength(24);
    expect(PUFF_MS).toBe(700);
    expect(SMOKE_FRAME).toBe(14);
    expect(puffFrame(puff[0], 100)?.frame).toBe(14);
  });

  it("flattens each particle by its own roll, 0.7 x a rand drawn last", () => {
    const seq = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1];
    let i = 0;
    const [p] = spawnPuff(0, 0, 100, () => seq[i++ % seq.length]);
    expect(p.roll).toBeCloseTo(0.7, 6);
    expect(puffFrame(p, 100)?.roll).toBeCloseTo(0.7, 6);
    const rolls = puff.map((q) => q.roll);
    expect(Math.min(...rolls)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...rolls)).toBeLessThanOrEqual(0.7);
    expect(new Set(rolls).size).toBeGreaterThan(1);
  });

  it("is nothing before it starts or from 700 ms", () => {
    expect(puffFrame(puff[0], -1)).toBeNull();
    expect(puffFrame(puff[0], 700)).toBeNull();
  });

  it("starts inside the radius and moves out", () => {
    for (const p of puff) {
      const a = puffFrame(p, 0)!;
      const b = puffFrame(p, 600)!;
      expect(dist(a)).toBeLessThanOrEqual(100);
      expect(dist(b)).toBeGreaterThan(dist(a));
    }
  });

  it("grows, fades in fast and is almost gone by 650 ms", () => {
    for (const p of puff) {
      expect(puffFrame(p, 0)!.alpha).toBe(0);
      expect(puffFrame(p, 70)!.alpha).toBeGreaterThan(0.6);
      expect(puffFrame(p, 650)!.alpha).toBeLessThan(0.1);
      expect(puffFrame(p, 500)!.size).toBeGreaterThan(puffFrame(p, 50)!.size);
    }
  });
});
