import { describe, expect, it } from "vitest";
import { bladeAnchor, createAnchorSmoother, createBladeAnchor, createBladeController, handArcs, sparkFrame, sparkTail, spawnSparks } from "../src/core/blade";

const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("createBladeController", () => {
  const run = (steps: [Parameters<ReturnType<typeof createBladeController>["update"]>[0], number][]) => {
    const c = createBladeController();
    return steps.map(([s, t]) => c.update(s, t));
  };

  it("is off in IDLE", () => {
    expect(run([["IDLE", 0]])[0]).toEqual({ hands: false, power: 0, dim: 0 });
  });

  it("sputters up to 0.4 and dims the room over the charge", () => {
    const [a, b, c] = run([["CHARGING", 0], ["CHARGING", 500], ["CHARGING", 1500]]);
    expect(a).toEqual({ hands: true, power: 0, dim: 0 });
    expect(b.power).toBeCloseTo(0.2);
    expect(b.dim).toBeCloseTo(0.5);
    expect(c).toEqual({ hands: true, power: 0.4, dim: 1 });
  });

  it("ignites from 0.4 to full over 300 ms and holds", () => {
    const [a, b, c, d] = run([["VANISH", 0], ["VANISH", 150], ["VANISH", 300], ["VANISHED", 400]]);
    expect(a).toEqual({ hands: true, power: 0.4, dim: 1 });
    expect(b.power).toBeCloseTo(0.7);
    expect(c.power).toBe(1);
    expect(d).toEqual({ hands: true, power: 1, dim: 1 });
  });

  it("fades out over 400 ms when the seal comes again, hands off at the end", () => {
    const [a, b, c] = run([["REAPPEAR", 0], ["REAPPEAR", 200], ["REAPPEAR", 400]]);
    expect(a).toEqual({ hands: true, power: 1, dim: 1 });
    expect(b.power).toBeCloseTo(0.5);
    expect(b.dim).toBeCloseTo(0.5);
    expect(c).toEqual({ hands: false, power: 0, dim: 0 });
  });
});

describe("bladeAnchor", () => {
  // A flat hand: every landmark at (x, y), except the middle knuckle (9) 0.1 above the wrist (0).
  const hand = (x: number, y: number) => {
    const pts = Array.from({ length: 21 }, () => ({ x, y }));
    pts[9] = { x, y: y - 0.1 };
    return pts;
  };

  it("takes the palm centre and wrist-to-knuckle size, in pixels", () => {
    const a = bladeAnchor([hand(0.5, 0.5)], 1000, 500)!;
    expect(a.x).toBeCloseTo(500);
    expect(a.y).toBeCloseTo((0.5 * 4 + 0.4) / 5 * 500);
    expect(a.r).toBeCloseTo(50);
  });

  it("picks the raised hand: the palm highest in the frame", () => {
    const a = bladeAnchor([hand(0.2, 0.8), hand(0.7, 0.3)], 1000, 500)!;
    expect(a.x).toBeCloseTo(700);
  });

  it("is null with no hand", () => {
    expect(bladeAnchor([], 1000, 500)).toBeNull();
  });
});

describe("createAnchorSmoother", () => {
  it("takes the first anchor as is, then eases half way", () => {
    const s = createAnchorSmoother();
    expect(s.update({ x: 100, y: 100, r: 10 }, 0)).toEqual({ x: 100, y: 100, r: 10 });
    expect(s.update({ x: 200, y: 50, r: 20 }, 33)).toEqual({ x: 150, y: 75, r: 15 });
  });

  it("holds a lost hand for 300 ms, then gives null, and starts fresh after", () => {
    const s = createAnchorSmoother();
    s.update({ x: 100, y: 100, r: 10 }, 0);
    expect(s.update(null, 300)).toEqual({ x: 100, y: 100, r: 10 });
    expect(s.update(null, 301)).toBeNull();
    expect(s.update({ x: 400, y: 400, r: 40 }, 400)).toEqual({ x: 400, y: 400, r: 40 });
  });

  it("forgets everything on reset", () => {
    const s = createAnchorSmoother();
    s.update({ x: 100, y: 100, r: 10 }, 0);
    s.reset();
    expect(s.update(null, 10)).toBeNull();
  });
});

describe("handArcs", () => {
  const anchor = { x: 300, y: 200, r: 40 };

  it("gives 6 arcs of 7 points from the centre, 1.5 r to 3 r long", () => {
    const arcs = handArcs(anchor, 42);
    expect(arcs).toHaveLength(6);
    for (const arc of arcs) {
      expect(arc).toHaveLength(7);
      expect(arc[0]).toEqual({ x: 300, y: 200 });
      const end = arc[6];
      const len = Math.hypot(end.x - 300, end.y - 200);
      expect(len).toBeGreaterThanOrEqual(60 - 1e-9);
      expect(len).toBeLessThanOrEqual(120 + 1e-9);
    }
  });

  it("is the same for the same seed and differs for another", () => {
    expect(handArcs(anchor, 7)).toEqual(handArcs(anchor, 7));
    expect(handArcs(anchor, 7)).not.toEqual(handArcs(anchor, 8));
  });
});

describe("sparks", () => {
  const anchor = { x: 300, y: 200, r: 40 };
  const sparks = spawnSparks(anchor, 10, seeded(3));

  it("spawns the count asked, at the anchor", () => {
    expect(sparks).toHaveLength(10);
    for (const s of sparks) expect(sparkFrame(s, 0)).toMatchObject({ x: 300, y: 200, alpha: 1 });
  });

  it("flies out, falls under gravity and fades, gone from 600 ms", () => {
    for (const s of sparks) {
      const a = sparkFrame(s, 100)!;
      const b = sparkFrame(s, 500)!;
      expect(Math.hypot(a.x - 300, a.y - 200)).toBeGreaterThan(0);
      // Gravity: the drop between 400 and 500 ms exceeds the drop between 0 and 100 ms.
      const d1 = sparkFrame(s, 100)!.y - sparkFrame(s, 0)!.y;
      const d2 = b.y - sparkFrame(s, 400)!.y;
      expect(d2).toBeGreaterThan(d1);
      expect(b.alpha).toBeLessThan(a.alpha);
      expect(sparkFrame(s, 600)).toBeNull();
      expect(sparkFrame(s, -1)).toBeNull();
    }
  });
});

describe("createBladeAnchor", () => {
  // Same flat hand as above: in a 1000 x 500 frame its size r is 50 px and its palm centre 10 px above y.
  const hand = (x: number, y: number) => {
    const pts = Array.from({ length: 21 }, () => ({ x, y }));
    pts[9] = { x, y: y - 0.1 };
    return pts;
  };
  const W = 1000, H = 500;

  it("starts between two clasped hands, palms up to 2.5 sizes apart", () => {
    const a = createBladeAnchor().update([hand(0.5, 0.6), hand(0.6, 0.5)], W, H, 0, false)!;
    expect(a.x).toBeCloseTo(550);
    expect(a.y).toBeCloseTo(265);
    expect(a.r).toBeCloseTo(50);
    expect(createBladeAnchor().update([hand(0.5, 0.5), hand(0.62, 0.5)], W, H, 0, false)!.x).toBeCloseTo(560);
  });

  it("moves to the raised hand once the hands are more than 2.5 sizes apart", () => {
    const b = createBladeAnchor();
    b.update([hand(0.5, 0.5), hand(0.55, 0.5)], W, H, 0, false);
    expect(b.update([hand(0.5, 0.8), hand(0.7, 0.3)], W, H, 33, false)!.x).toBeCloseTo(700);
  });

  it("goes back between the hands when they clasp again (1.5 sizes or closer), as for the ending seal", () => {
    const b = createBladeAnchor();
    b.update([hand(0.5, 0.8), hand(0.7, 0.3)], W, H, 0, false);
    expect(b.update([hand(0.5, 0.5), hand(0.6, 0.45)], W, H, 33, false)!.x).toBeCloseTo(600);
    const back = b.update([hand(0.5, 0.5), hand(0.55, 0.45)], W, H, 66, false)!;
    expect(back.x).toBeCloseTo(525);
    expect(back.y).toBeCloseTo(227.5);
    expect(b.update([hand(0.5, 0.5), hand(0.6, 0.45)], W, H, 99, false)!.x).toBeCloseTo(550);
  });

  it("from clasped, waits 200 ms on a single hand before following it", () => {
    const b = createBladeAnchor();
    b.update([hand(0.5, 0.5), hand(0.55, 0.5)], W, H, 0, false);
    expect(b.update([hand(0.5, 0.5)], W, H, 100, false)).toBeNull();
    expect(b.update([hand(0.5, 0.5)], W, H, 299, false)).toBeNull();
    expect(b.update([hand(0.3, 0.2)], W, H, 300, false)!.x).toBeCloseTo(300);
  });

  it("goes back between both hands if they show again within the 200 ms", () => {
    const b = createBladeAnchor();
    b.update([hand(0.5, 0.5), hand(0.55, 0.5)], W, H, 0, false);
    b.update([hand(0.5, 0.5)], W, H, 100, false);
    expect(b.update([hand(0.5, 0.5), hand(0.55, 0.5)], W, H, 150, false)!.x).toBeCloseTo(525);
    expect(b.update([hand(0.5, 0.5)], W, H, 300, false)).toBeNull();
  });

  it("goes back between the hands while a recorded gesture is held, however far apart the palms read", () => {
    const b = createBladeAnchor();
    b.update([hand(0.5, 0.8), hand(0.7, 0.3)], W, H, 0, false);
    expect(b.update([hand(0.5, 0.5), hand(0.6, 0.45)], W, H, 33, true)!.x).toBeCloseTo(550);
    expect(b.update([hand(0.5, 0.5), hand(0.6, 0.45)], W, H, 66, false)!.x).toBeCloseTo(550);
  });

  it("is null with no hand, and starts between the hands again after a reset", () => {
    const b = createBladeAnchor();
    expect(b.update([], W, H, 0, false)).toBeNull();
    b.update([hand(0.5, 0.8), hand(0.9, 0.3)], W, H, 10, false);
    b.reset();
    expect(b.update([hand(0.5, 0.5), hand(0.55, 0.5)], W, H, 20, false)!.x).toBeCloseTo(525);
  });
});

describe("sparkTail", () => {
  const spark = { x0: 0, y0: 0, vx: 1, vy: 0 };
  it("streaks from where the spark was 30 ms ago to where it is", () => {
    const s = sparkTail(spark, 100, 30)!;
    expect(s.x0).toBeCloseTo(70);
    expect(s.y0).toBeCloseTo(2.94);
    expect(s.x1).toBeCloseTo(100);
    expect(s.y1).toBeCloseTo(6);
    expect(s.alpha).toBeCloseTo(1 - 100 / 600);
  });
  it("starts no earlier than the spark's birth", () => {
    const s = sparkTail(spark, 10, 30)!;
    expect(s.x0).toBe(0);
    expect(s.y0).toBe(0);
  });
  it("is gone at the end of its life", () => {
    expect(sparkTail(spark, 600, 30)).toBeNull();
  });
});

describe("createAnchorSmoother hold", () => {
  it("keeps the last anchor while held, however long the hands are lost", () => {
    const s = createAnchorSmoother();
    s.update({ x: 100, y: 100, r: 10 }, 0);
    expect(s.update(null, 1000, true)).toEqual({ x: 100, y: 100, r: 10 });
    expect(s.update(null, 1001)).toBeNull();
  });
});
