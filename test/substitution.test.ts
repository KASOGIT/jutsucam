import { describe, expect, it } from "vitest";
import { createSubstitutionController, landingDust, LOG_LIGHT, logDrop, logLayout, logLift, logLight, logShadow, logSquash } from "../src/core/substitution";

describe("createSubstitutionController", () => {
  it("runs the segmenter only while charging, to freeze the person box", () => {
    const c = createSubstitutionController();
    expect(c.update("IDLE", 0)).toEqual({ segmenter: false, hidden: false, puffMs: null });
    expect(c.update("CHARGING", 100)).toEqual({ segmenter: true, hidden: false, puffMs: null });
    expect(c.update("CHARGING", 1000)).toEqual({ segmenter: true, hidden: false, puffMs: null });
  });

  it("puffs for 700 ms from the start of the vanish and hides the user from 60 ms, when the smoke is densest", () => {
    const c = createSubstitutionController();
    c.update("CHARGING", 0);
    expect(c.update("VANISH", 1000)).toEqual({ segmenter: false, hidden: false, puffMs: 0 });
    expect(c.update("VANISH", 1059)).toEqual({ segmenter: false, hidden: false, puffMs: 59 });
    expect(c.update("VANISH", 1060)).toEqual({ segmenter: false, hidden: true, puffMs: 60 });
    expect(c.update("VANISH", 1699)).toEqual({ segmenter: false, hidden: true, puffMs: 699 });
    expect(c.update("VANISH", 1700)).toEqual({ segmenter: false, hidden: true, puffMs: null });
    expect(c.update("VANISHED", 5000)).toEqual({ segmenter: false, hidden: true, puffMs: null });
  });

  it("puffs again on the return and shows the user from 60 ms", () => {
    const c = createSubstitutionController();
    c.update("VANISHED", 0);
    expect(c.update("REAPPEAR", 1000)).toEqual({ segmenter: false, hidden: true, puffMs: 0 });
    expect(c.update("REAPPEAR", 1059)).toEqual({ segmenter: false, hidden: true, puffMs: 59 });
    expect(c.update("REAPPEAR", 1060)).toEqual({ segmenter: false, hidden: false, puffMs: 60 });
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

describe("logSquash", () => {
  const sq = (t: number, sx: number, sy: number) => {
    const got = logSquash(t);
    expect(got.sx).toBeCloseTo(sx, 6);
    expect(got.sy).toBeCloseTo(sy, 6);
  };
  it("squashes on landing at 550 ms and springs back by 700 ms", () => {
    sq(0, 1, 1);
    sq(549, 1, 1);
    sq(550, 1.06, 0.88);
    sq(625, 1.03, 0.94);
    sq(700, 1, 1);
    sq(5000, 1, 1);
  });
});

describe("logLift", () => {
  it("hops up 0.15 of its height, tilting to -8 degrees and fading out over 450 ms", () => {
    expect(logLift(-1)).toBeNull();
    const a = logLift(0)!;
    expect(a.dy).toBeCloseTo(0, 6);
    expect(a.angle).toBeCloseTo(0, 6);
    expect(a.alpha).toBeCloseTo(1, 6);
    const b = logLift(225)!;
    expect(b.dy).toBeCloseTo(-0.1125, 6);
    expect(b.angle).toBeCloseTo(-4, 6);
    expect(b.alpha).toBeCloseTo(0.5, 6);
    expect(logLift(449)!.alpha).toBeGreaterThan(0);
    expect(logLift(450)).toBeNull();
  });
});

describe("logShadow", () => {
  const sh = (dy: number, alpha: number, scale: number) => {
    const got = logShadow(dy);
    expect(got.alpha).toBeCloseTo(alpha, 6);
    expect(got.scale).toBeCloseTo(scale, 6);
  };
  it("is darkest and widest with the log on the floor, lighter and smaller as it rises", () => {
    sh(0, 0.5, 1);
    sh(-0.3, 0.325, 0.8);
    sh(-0.6, 0.15, 0.6);
    sh(-1, 0.15, 0.6);
    sh(0.05, 0.5, 1);
  });
});

describe("logLight", () => {
  // A 10 x 4 plate; the log at x 0.4 to 0.6, full height: left band x 0.2 to 0.4 (cells 2, 3), right 0.6 to 0.8 (cells 6, 7).
  const rect = { x: 0.4, y: 0, w: 0.2, h: 1 };
  const plate = (paint: (x: number) => [number, number, number]) => {
    const px = new Uint8ClampedArray(10 * 4 * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 10; x++) px.set([...paint(x), 255], (y * 10 + x) * 4);
    return px;
  };
  const near = (got: number[], want: number[]) => want.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 4));

  it("keys from the brighter side and tints by the room around the log", () => {
    const light = logLight(plate((x) => (x >= 6 ? [255, 255, 255] : [0, 0, 0])), 10, 4, rect);
    expect(light.key).toBeCloseTo(1, 6);
    near(light.tint, [1, 1, 1]);
    expect(light.level).toBeCloseTo(1, 4);
    expect(logLight(plate((x) => (x < 4 ? [255, 255, 255] : [0, 0, 0])), 10, 4, rect).key).toBeCloseTo(-1, 6);
  });

  it("reads only the bands beside the log", () => {
    const light = logLight(plate((x) => (x >= 2 && x < 4) || (x >= 6 && x < 8) ? [128, 128, 128] : [255, 0, 0]), 10, 4, rect);
    near(light.tint, [1, 1, 1]);
    expect(light.key).toBeCloseTo(0, 6);
    expect(light.level).toBeCloseTo(1.0039, 4);
  });

  it("caps a saturated room's tint and keeps the level in 0.5 to 1.2", () => {
    const red = logLight(plate(() => [255, 0, 0]), 10, 4, rect);
    near(red.tint, [1.5, 0.5, 0.5]);
    expect(red.level).toBeCloseTo(0.5, 6);
    expect(red.key).toBeCloseTo(0, 6);
  });

  it("is neutral in a black room and uses the other band when one is off the frame", () => {
    const black = logLight(plate(() => [0, 0, 0]), 10, 4, rect);
    near(black.tint, [1, 1, 1]);
    expect(black.level).toBeCloseTo(0.5, 6);
    expect(black.key).toBe(0);
    const edge = logLight(plate((x) => (x >= 2 ? [255, 255, 255] : [0, 0, 0])), 10, 4, { x: 0, y: 0, w: 0.2, h: 1 });
    expect(edge.key).toBeCloseTo(0, 6);
    expect(edge.level).toBeCloseTo(1.2, 6);
  });
});

describe("logLight, more", () => {
  const plate = (w: number, h: number, paint: (x: number, y: number) => [number, number, number]) => {
    const px = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set([...paint(x, y), 255], (y * w + x) * 4);
    return px;
  };
  const rect = { x: 0.4, y: 0, w: 0.2, h: 1 };

  it("normalises the key by both sides' luminance", () => {
    const grey = (v: number): [number, number, number] => [v, v, v];
    const light = logLight(plate(10, 4, (x) => grey(x < 5 ? 64 : 191)), 10, 4, rect);
    expect(light.key).toBeCloseTo((191 - 64) / (191 + 64), 4);
  });

  it("reads only the rows the log covers", () => {
    const light = logLight(plate(10, 4, (x, y) => (y < 2 ? [0, 0, 0] : [255, 255, 255])), 10, 4, { x: 0.4, y: 0.5, w: 0.2, h: 0.5 });
    expect(light.level).toBeCloseTo(1.2, 6);
  });

  it("pools the pixels of both bands, so a band clipped by the frame weighs less", () => {
    // Log at x 0.1 to 0.3: left band x -0.1 to 0.1 (cell 0), right 0.3 to 0.5 (cells 3, 4).
    const light = logLight(plate(10, 4, (x) => (x === 0 ? [255, 255, 255] : [0, 0, 0])), 10, 4, { x: 0.1, y: 0, w: 0.2, h: 1 });
    expect(light.level).toBeCloseTo(2 / 3, 4);
  });

  it("is neutral when both bands are off the frame", () => {
    expect(logLight(plate(10, 4, () => [255, 0, 0]), 10, 4, { x: 0, y: 0, w: 1, h: 1 })).toEqual({ tint: [1, 1, 1], level: 1, key: 0 });
  });
});

describe("landingDust", () => {
  it("kicks 12 flattened puffs out along the floor, 6 each way from the base", () => {
    const rect = { x: 100, y: 50, w: 100, h: 200 };
    const dust = landingDust(rect, () => 0.5);
    expect(dust).toHaveLength(12);
    dust.forEach((p, i) => {
      const s = i < 6 ? -1 : 1;
      expect(p.x0).toBeCloseTo(150 + 30 * s, 6);
      expect(p.y0).toBeCloseTo(250, 6);
      expect(p.vx).toBeCloseTo(s * 100 * 1.2, 6);
      expect(p.vy).toBeCloseTo(-100 * 0.2, 6);
      expect(p.size).toBeCloseTo(40, 6);
      expect(p.spin).toBeCloseTo(0, 6);
      expect(p.heading).toBeCloseTo(Math.PI, 6);
      expect(p.roll).toBe(1);
    });
    const lo = landingDust(rect, () => 0)[0];
    expect(lo.vx).toBeCloseTo(-80, 6);
    expect(lo.vy).toBeCloseTo(-10, 6);
    expect(lo.size).toBeCloseTo(30, 6);
  });
});

describe("LOG_LIGHT", () => {
  it("holds the shading and shadow constants", () => {
    expect(LOG_LIGHT).toEqual({ ambient: 0.45, diffuse: 0.7, shadow: 0.5, shadowRx: 0.8, shadowRy: 0.14 });
  });
});
