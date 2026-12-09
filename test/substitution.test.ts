import { describe, expect, it } from "vitest";
import { createSubstitutionController, logDrop, logLayout } from "../src/core/substitution";

describe("createSubstitutionController", () => {
  it("runs the segmenter only while charging, to freeze the person box", () => {
    const c = createSubstitutionController();
    expect(c.update("IDLE", 0)).toEqual({ segmenter: false, hidden: false, puffMs: null });
    expect(c.update("CHARGING", 100)).toEqual({ segmenter: true, hidden: false, puffMs: null });
    expect(c.update("CHARGING", 1000)).toEqual({ segmenter: true, hidden: false, puffMs: null });
  });

  it("puffs for 700 ms from the start of the vanish and hides the user from 150 ms", () => {
    const c = createSubstitutionController();
    c.update("CHARGING", 0);
    expect(c.update("VANISH", 1000)).toEqual({ segmenter: false, hidden: false, puffMs: 0 });
    expect(c.update("VANISH", 1149)).toEqual({ segmenter: false, hidden: false, puffMs: 149 });
    expect(c.update("VANISH", 1150)).toEqual({ segmenter: false, hidden: true, puffMs: 150 });
    expect(c.update("VANISH", 1699)).toEqual({ segmenter: false, hidden: true, puffMs: 699 });
    expect(c.update("VANISH", 1700)).toEqual({ segmenter: false, hidden: true, puffMs: null });
    expect(c.update("VANISHED", 5000)).toEqual({ segmenter: false, hidden: true, puffMs: null });
  });

  it("puffs again on the return and shows the user from 150 ms", () => {
    const c = createSubstitutionController();
    c.update("VANISHED", 0);
    expect(c.update("REAPPEAR", 1000)).toEqual({ segmenter: false, hidden: true, puffMs: 0 });
    expect(c.update("REAPPEAR", 1149)).toEqual({ segmenter: false, hidden: true, puffMs: 149 });
    expect(c.update("REAPPEAR", 1150)).toEqual({ segmenter: false, hidden: false, puffMs: 150 });
    expect(c.update("REAPPEAR", 1700)).toEqual({ segmenter: false, hidden: false, puffMs: null });
    expect(c.update("IDLE", 3000)).toEqual({ segmenter: false, hidden: false, puffMs: null });
  });
});

describe("logLayout", () => {
  const near = (got: { x: number; y: number; w: number; h: number }, want: { x: number; y: number; w: number; h: number }) => {
    for (const k of ["x", "y", "w", "h"] as const) expect(got[k]).toBeCloseTo(want[k], 6);
  };
  it("stands a log 0.7 of the person's height, 0.45 as wide as tall, centred on them, base on their bottom", () => {
    near(logLayout({ x0: 0.3, y0: 0.2, x1: 0.7, y1: 1 }, 1000, 500), { x: 437, y: 220, w: 126, h: 280 });
    near(logLayout({ x0: 0.6, y0: 0.4, x1: 0.9, y1: 0.9 }, 1000, 500), { x: 710.625, y: 275, w: 78.75, h: 175 });
  });

  it("centres a half-height log on the frame bottom with no person box", () => {
    near(logLayout(null, 1000, 500), { x: 443.75, y: 250, w: 112.5, h: 250 });
  });
});

describe("logDrop", () => {
  const close = (got: { dy: number; angle: number } | null, dy: number, angle: number) => {
    expect(got).not.toBeNull();
    expect(got!.dy).toBeCloseTo(dy, 6);
    expect(got!.angle).toBeCloseTo(angle, 6);
  };

  it("shows no log before 300 ms into the vanish", () => {
    expect(logDrop(0)).toBeNull();
    expect(logDrop(299)).toBeNull();
  });

  it("falls from 0.6 of its height up, tilted 12 degrees, to rest at 550 ms, accelerating", () => {
    close(logDrop(300), -0.6, 12);
    close(logDrop(425), -0.45, 9);
    close(logDrop(550), 0, 0);
  });

  it("bounces to 0.08 up and -3 degrees at 625 ms, then rests from 700 ms", () => {
    close(logDrop(625), -0.08, -3);
    close(logDrop(700), 0, 0);
    close(logDrop(5000), 0, 0);
  });
});
