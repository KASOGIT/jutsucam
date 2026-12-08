import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createSealDetector, evaluateSeal, measureSeal, type Hand, type HandFrame } from "../src/core/sealDetector";

const W = 1280;
const H = 720;

// Pixel geometry: wrist at y=600, middle MCP at y=500 (s = 100 px), PIPs at y=460 (140 px from wrist),
// extended tips at y=400 (200 px), fist tips at y=520 (80 px, closer than the PIP).
function hand(wristX: number, tipX: number, opts: { fist?: boolean; score?: number } = {}): Hand {
  const px = Array.from({ length: 21 }, () => ({ x: wristX, y: 600 }));
  px[9] = { x: wristX, y: 500 };
  for (const i of [6, 10, 14, 18]) px[i] = { x: wristX, y: 460 };
  for (const i of [8, 12, 16, 20]) px[i] = opts.fist ? { x: wristX, y: 520 } : { x: tipX, y: 400 };
  return { score: opts.score ?? 0.9, landmarks: px.map((p) => ({ x: p.x / W, y: p.y / H })) };
}

function pair(wristGapPx: number, tipGapPx: number, opts: { fist?: boolean; scores?: [number, number] } = {}): HandFrame {
  return {
    width: W,
    height: H,
    hands: [
      hand(640 - wristGapPx / 2, 640 - tipGapPx / 2, { fist: opts.fist, score: opts.scores?.[0] }),
      hand(640 + wristGapPx / 2, 640 + tipGapPx / 2, { fist: opts.fist, score: opts.scores?.[1] }),
    ],
  };
}

function scaled(frame: HandFrame, k: number): HandFrame {
  return {
    ...frame,
    hands: frame.hands.map((h) => ({ ...h, landmarks: h.landmarks.map((p) => ({ x: p.x * k, y: p.y * k })) })),
  };
}

const prayer = pair(40, 10);
const noHands: HandFrame = { width: W, height: H, hands: [] };

describe("evaluateSeal", () => {
  it("is true for the prayer pose", () => {
    expect(evaluateSeal(prayer, false)).toBe(true);
  });

  it("is false with hands apart, even when previously true", () => {
    expect(evaluateSeal(pair(400, 400), true)).toBe(false);
  });

  it("is false for fists pressed together", () => {
    expect(evaluateSeal(pair(40, 10, { fist: true }), false)).toBe(false);
  });

  it("is false with zero or one hand", () => {
    expect(evaluateSeal(noHands, true)).toBe(false);
    expect(evaluateSeal({ ...prayer, hands: [prayer.hands[0]] }, true)).toBe(false);
  });

  // 1.3, not the plan's 0.9: a real held seal measures 0.89 to 0.93 (fixture prayer-held).
  it("requires the wrist distance ratio strictly below 1.3", () => {
    expect(evaluateSeal(pair(129, 10), false)).toBe(true);
    expect(evaluateSeal(pair(130, 10), false)).toBe(false);
  });

  it("enters only when the tip ratio is strictly below 0.35", () => {
    expect(evaluateSeal(pair(40, 34), false)).toBe(true);
    expect(evaluateSeal(pair(40, 35), false)).toBe(false);
  });

  it("exits only when the tip ratio is strictly above 0.55", () => {
    expect(evaluateSeal(pair(40, 55), true)).toBe(true);
    expect(evaluateSeal(pair(40, 56), true)).toBe(false);
  });

  it("keeps the previous value at a tip ratio of 0.45", () => {
    expect(evaluateSeal(pair(40, 45), true)).toBe(true);
    expect(evaluateSeal(pair(40, 45), false)).toBe(false);
  });

  it("requires each hand score strictly above 0.3", () => {
    expect(evaluateSeal(pair(40, 10, { scores: [0.9, 0.3] }), false)).toBe(false);
    expect(evaluateSeal(pair(40, 10, { scores: [0.31, 0.9] }), false)).toBe(true);
  });

  it("gives the same result when the person is half the size", () => {
    expect(evaluateSeal(scaled(prayer, 0.5), false)).toBe(true);
    expect(evaluateSeal(scaled(pair(40, 35), 0.5), false)).toBe(false);
    expect(evaluateSeal(scaled(pair(40, 55), 0.5), true)).toBe(true);
  });

  it("measures distances in pixels, not normalized 16:9 units", () => {
    // 60 px tip gap / 100 px = 0.6: not a seal. In normalized units it would read 0.34 and pass.
    expect(evaluateSeal(pair(40, 60), false)).toBe(false);
  });

  it("does not depend on hand order", () => {
    expect(evaluateSeal({ ...prayer, hands: [...prayer.hands].reverse() }, false)).toBe(true);
  });
});

describe("createSealDetector", () => {
  it("keeps a true seal through a hand dropout of up to 250 ms", () => {
    const d = createSealDetector();
    expect(d.update(prayer, 0)).toBe(true);
    expect(d.update(noHands, 200)).toBe(true);
    expect(d.update(noHands, 250)).toBe(true);
    expect(d.update(noHands, 251)).toBe(false);
  });

  it("measures the dropout from the last frame with two hands", () => {
    const d = createSealDetector();
    d.update(prayer, 0);
    d.update(prayer, 100);
    expect(d.update(noHands, 350)).toBe(true);
    expect(d.update(noHands, 351)).toBe(false);
  });

  it("does not hold a seal through a frame where both hands are seen apart", () => {
    const d = createSealDetector();
    d.update(prayer, 0);
    expect(d.update(pair(400, 400), 33)).toBe(false);
  });

  it("stays false through a dropout when it was false", () => {
    const d = createSealDetector();
    d.update(pair(400, 400), 0);
    expect(d.update(noHands, 100)).toBe(false);
  });

  it("applies hysteresis across frames", () => {
    const d = createSealDetector();
    expect(d.update(pair(40, 50), 0)).toBe(false);
    expect(d.update(prayer, 33)).toBe(true);
    expect(d.update(pair(40, 50), 66)).toBe(true);
  });
});

describe("measureSeal", () => {
  it("is null without exactly two hands", () => {
    expect(measureSeal(noHands)).toBeNull();
    expect(measureSeal({ ...prayer, hands: [prayer.hands[0]] })).toBeNull();
  });

  it("reports the ratios in units of s and whether each hand has its fingers extended", () => {
    const m = measureSeal(pair(60, 30))!;
    expect(m.wristRatio).toBeCloseTo(0.6);
    expect(m.tipRatio).toBeCloseTo(0.3);
    expect(m.extended).toEqual([true, true]);
  });

  it("flags folded fingers per hand", () => {
    expect(measureSeal(pair(40, 10, { fist: true }))!.extended).toEqual([false, false]);
  });

  it("reports the lowest hand score", () => {
    expect(measureSeal(pair(40, 10, { scores: [0.8, 0.35] }))!.minScore).toBeCloseTo(0.35);
  });
});

// Recorded in Meet: hands apart, then palms pressed together and held from about 0.8 s to the end.
describe("recorded fixture prayer-held", () => {
  const { frames } = JSON.parse(readFileSync(new URL("./fixtures/prayer-held.json", import.meta.url), "utf8")) as {
    frames: { t: number; w: number; h: number; hands: Hand[] }[];
  };
  const replay = () => {
    const detector = createSealDetector();
    return frames.map((f) => ({ t: f.t, seal: detector.update({ width: f.w, height: f.h, hands: f.hands }, f.t) }));
  };

  it("has no seal while the hands are apart", () => {
    expect(replay().filter((r) => r.t < 700).every((r) => !r.seal)).toBe(true);
  });

  it("holds the seal on every frame once the palms are together", () => {
    const held = replay().filter((r) => r.t >= 1000);
    expect(held.filter((r) => !r.seal).map((r) => Math.round(r.t))).toEqual([]);
  });
});
