import { describe, expect, it } from "vitest";
import { createCountHistory, createRecorder, isRecordedJutsu, normalizePose, poseDistance, addStepError, readRecordings, samePose, withoutGesture, withStep, type Sample } from "../src/core/gesture";
import type { Point } from "../src/core/blade";

// A 21-point hand in pixels: wrist at the origin, landmark 9 at (0, -100), the others spread out.
const BASE: Point[] = Array.from({ length: 21 }, (_, i) => (i === 0 ? { x: 0, y: 0 } : i === 9 ? { x: 0, y: -100 } : { x: (i % 5) * 15 - 30, y: -20 - i * 6 }));
const OTHER: Point[] = BASE.map((p, i) => (i === 0 || i === 9 ? p : { x: -p.x * 1.5, y: p.y * 0.6 }));

// Places a pixel hand at (dx, dy) scaled by s, in a w x h frame, as MediaPipe's 0 to 1 coordinates.
const place = (hand: Point[], dx: number, dy: number, s: number, w: number, h: number) => hand.map((p) => ({ x: (dx + p.x * s) / w, y: (dy + p.y * s) / h }));

describe("normalizePose", () => {
  it("is null with no hands and has 42 values per hand", () => {
    expect(normalizePose([], 16 / 9)).toBeNull();
    expect(normalizePose([place(BASE, 800, 600, 1, 1600, 900)], 16 / 9)?.length).toBe(42);
    expect(normalizePose([place(BASE, 600, 600, 1, 1600, 900), place(OTHER, 1000, 600, 1, 1600, 900)], 16 / 9)?.length).toBe(84);
  });
});

describe("poseDistance", () => {
  const pose = (hands: Point[][], w = 1600, h = 900) => normalizePose(hands, w / h)!;
  const one = pose([place(BASE, 800, 600, 1, 1600, 900)]);
  const two = pose([place(BASE, 600, 600, 1, 1600, 900), place(OTHER, 1000, 600, 1, 1600, 900)]);

  it("is 0 for the same pose moved, scaled, or seen in another frame aspect", () => {
    expect(poseDistance(one, pose([place(BASE, 300, 500, 1, 1600, 900)]))).toBeCloseTo(0, 6);
    expect(poseDistance(one, pose([place(BASE, 800, 700, 2, 1600, 900)]))).toBeCloseTo(0, 6);
    expect(poseDistance(one, pose([place(BASE, 600, 600, 1, 1200, 900)], 1200, 900))).toBeCloseTo(0, 6);
    expect(poseDistance(two, pose([place(BASE, 500, 650, 1.5, 1600, 900), place(OTHER, 1100, 650, 1.5, 1600, 900)]))).toBeCloseTo(0, 6);
  });

  it("is 0 whichever hand the tracker lists first", () => {
    expect(poseDistance(two, pose([place(OTHER, 1000, 600, 1, 1600, 900), place(BASE, 600, 600, 1, 1600, 900)]))).toBeCloseTo(0, 6);
  });

  it("grows with the difference between poses", () => {
    const near = pose([place(BASE.map((p, i) => (i === 8 ? { x: p.x + 10, y: p.y } : p)), 800, 600, 1, 1600, 900)]);
    const far = pose([place(OTHER, 800, 600, 1, 1600, 900)]);
    expect(poseDistance(one, near)).toBeGreaterThan(0);
    expect(poseDistance(one, far)).toBeGreaterThan(poseDistance(one, near));
  });

  it("is Infinity between one and two hands", () => {
    expect(poseDistance(one, two)).toBe(Infinity);
  });
});

describe("createRecorder", () => {
  const hand = place(BASE, 800, 600, 1, 1600, 900);
  const s = (n: number): Sample => ({ hands: Array.from({ length: n }, () => hand), aspect: 16 / 9 });
  const run = (counts: number[]) => {
    const rec = createRecorder(2000, 5);
    counts.forEach((n, i) => rec.push(s(n), i * 100));
    return rec.push(s(0), 2000);
  };

  it("is not done before the duration", () => {
    const rec = createRecorder(2000, 5);
    expect(rec.push(s(2), 0)).toEqual({ done: false });
    expect(rec.push(s(2), 1999)).toEqual({ done: false });
  });

  it("ends at the duration with the frames that had hands", () => {
    const out = run([2, 2, 0, 2, 2, 2, 2]);
    expect(out).toMatchObject({ done: true });
    expect("samples" in out && out.samples.length).toBe(6);
  });

  it("keeps the majority hand count, two hands on a tie", () => {
    const most1 = run([1, 1, 1, 1, 1, 1, 2, 2, 2, 2]);
    expect("samples" in most1 && most1.samples.every((x) => x.hands.length === 1) && most1.samples.length).toBe(6);
    const tie = run([1, 1, 1, 1, 1, 2, 2, 2, 2, 2]);
    expect("samples" in tie && tie.samples.every((x) => x.hands.length === 2) && tie.samples.length).toBe(5);
  });

  it("reports no hands seen with fewer than 5 kept frames", () => {
    expect(run([0, 0, 2, 2, 2, 2])).toEqual({ done: true, error: "no hands seen" });
    expect(run([1, 1, 1, 1, 2, 2, 2, 2])).toEqual({ done: true, error: "no hands seen" });
  });
});

describe("readRecordings", () => {
  const hand = place(BASE, 800, 600, 1, 1600, 900);
  const good = { hands: [hand], aspect: 16 / 9 };
  const fist = { hands: [place(BASE, 700, 500, 1, 1600, 900)], aspect: 16 / 9 };

  it("reads a gesture stored before combinations as a single step", () => {
    expect(readRecordings({ crowVanish: [good], shadowClones: [good], lightningBlade: [good] })).toEqual({ crowVanish: [[good]], shadowClones: [[good]], lightningBlade: [[good]] });
    expect(readRecordings({ substitution: [good] })).toEqual({ substitution: [[good]] });
    expect(readRecordings({ fireball: [good] })).toEqual({ fireball: [[good]] });
    expect(readRecordings({ hologram: [good] })).toEqual({ hologram: [[good]] });
    expect(readRecordings({ dustCube: [good] })).toEqual({ dustCube: [[good]] });
    expect(readRecordings({ vortexVanish: [good] })).toEqual({ vortexVanish: [[good]] });
    expect(readRecordings({ reaperSeal: [good] })).toEqual({ reaperSeal: [[good]] });
  });

  it("keeps the steps of a combination in order", () => {
    expect(readRecordings({ fireball: [[good], [fist, fist], [good]] })).toEqual({ fireball: [[good], [fist, fist], [good]] });
  });

  it("keeps at most the first three steps", () => {
    expect(readRecordings({ fireball: [[good], [fist], [good], [fist]] })).toEqual({ fireball: [[good], [fist], [good]] });
  });

  it("drops a step with no valid sample, and the gesture once no step is left", () => {
    const bad = { hands: [], aspect: 1 };
    expect(readRecordings({ fireball: [[good], [bad], [fist]] })).toEqual({ fireball: [[good], [fist]] });
    expect(readRecordings({ fireball: [[bad], []] })).toEqual({});
  });

  it("drops anything else", () => {
    expect(readRecordings(null)).toEqual({});
    expect(readRecordings("x")).toEqual({});
    expect(readRecordings({ rasengan: [good], other: [good] })).toEqual({});
    const bad = [{ hands: [hand.slice(0, 20)], aspect: 1 }, { hands: [], aspect: 1 }, { hands: [hand], aspect: 0 }, { hands: [hand, hand, hand], aspect: 1 }, 3];
    expect(readRecordings({ shadowClones: [...bad, good] })).toEqual({ shadowClones: [[good]] });
    expect(readRecordings({ shadowClones: bad })).toEqual({});
  });
});

describe("withStep", () => {
  const hand = place(BASE, 800, 600, 1, 1600, 900);
  const open = { hands: [hand], aspect: 16 / 9 };
  const fist = { hands: [place(BASE, 700, 500, 1, 1600, 900)], aspect: 16 / 9 };

  it("starts the combination over with a first step", () => {
    expect(withStep({ fireball: [[open], [fist]], hologram: [[open]] }, "fireball", [fist], 0)).toEqual({ fireball: [[fist]], hologram: [[open]] });
  });

  it("adds a step at the end of the combination", () => {
    expect(withStep({ fireball: [[open]] }, "fireball", [fist], 1)).toEqual({ fireball: [[open], [fist]] });
  });

  it("makes an added step the first one when the gesture is gone meanwhile", () => {
    expect(withStep({}, "fireball", [fist], 1)).toEqual({ fireball: [[fist]] });
  });

  it("adds a step once when two call tabs record it", () => {
    const once = withStep({ fireball: [[open]] }, "fireball", [fist], 1);
    expect(withStep(once, "fireball", [fist], 1)).toEqual({ fireball: [[open], [fist]] });
  });
});

describe("samePose", () => {
  const at = (hand: Point[], x: number) => ({ hands: [place(hand, x, 600, 1, 1600, 900)], aspect: 16 / 9 });

  it("tells a pose made again, elsewhere in the frame, from another one", () => {
    expect(samePose([at(BASE, 500), at(BASE, 510)], [at(BASE, 800)], 0.25)).toBe(true);
    expect(samePose([at(OTHER, 500), at(OTHER, 510)], [at(BASE, 800)], 0.25)).toBe(false);
  });

  it("goes by most frames, so a frame caught on the way does not count", () => {
    expect(samePose([at(BASE, 500), at(OTHER, 500), at(OTHER, 510)], [at(BASE, 800)], 0.25)).toBe(false);
  });
});

describe("addStepError", () => {
  const open = { hands: [place(BASE, 800, 600, 1, 1600, 900)], aspect: 16 / 9 };

  it("allows a step after the first and the second", () => {
    expect(addStepError({ fireball: [[open]] }, "fireball")).toBeNull();
    expect(addStepError({ fireball: [[open], [open]] }, "fireball")).toBeNull();
  });

  it("refuses without a first step, or with three steps already", () => {
    expect(addStepError({}, "fireball")).toBe("record the first gesture first");
    expect(addStepError({ fireball: [[open], [open], [open]] }, "fireball")).toBe("a combination has at most 3 steps");
  });
});

describe("withoutGesture", () => {
  const hand = place(BASE, 800, 600, 1, 1600, 900);
  const good = { hands: [hand], aspect: 16 / 9 };

  it("removes only the given jutsu's recording", () => {
    expect(withoutGesture({ fireball: [[good]], hologram: [[good]] }, "fireball")).toEqual({ hologram: [[good]] });
  });

  it("leaves the recordings unchanged when that jutsu has none", () => {
    expect(withoutGesture({ hologram: [[good]] }, "fireball")).toEqual({ hologram: [[good]] });
    expect(withoutGesture({}, "crowVanish")).toEqual({});
  });

  it("does not modify the recordings it is given", () => {
    const recordings = { fireball: [[good]], hologram: [[good]] };
    withoutGesture(recordings, "fireball");
    expect(recordings).toEqual({ fireball: [[good]], hologram: [[good]] });
  });
});

describe("isRecordedJutsu", () => {
  it.each(["crowVanish", "shadowClones", "lightningBlade", "substitution", "fireball", "hologram", "dustCube", "vortexVanish", "reaperSeal"])("accepts %s", (jutsu) => {
    expect(isRecordedJutsu(jutsu)).toBe(true);
  });

  it.each([undefined, "", "rasengan", "constructor"])("rejects %j", (jutsu) => {
    expect(isRecordedJutsu(jutsu)).toBe(false);
  });
});

describe("createCountHistory", () => {
  it("measures the longest stretch where the hand count differed", () => {
    const h = createCountHistory(5000);
    [2, 2, 1, 0, 2].forEach((n, i) => h.push(n, i * 100));
    expect(h.longestOff(2, 400)).toBe(200);
    expect(h.longestOff(1, 400)).toBe(200);
  });

  it("counts a stretch still running up to now", () => {
    const h = createCountHistory(5000);
    [2, 1, 1].forEach((n, i) => h.push(n, i * 100));
    expect(h.longestOff(2, 300)).toBe(200);
  });

  it("is 0 when the count always matched, and forgets stretches older than the window", () => {
    const h = createCountHistory(5000);
    h.push(2, 0);
    h.push(2, 100);
    expect(h.longestOff(2, 200)).toBe(0);
    const old = createCountHistory(5000);
    old.push(1, 0);
    old.push(2, 500);
    old.push(2, 5900);
    expect(old.longestOff(2, 6000)).toBe(0);
  });
});

describe("poseDistance with a tilted pose", () => {
  const rotate = (hand: Point[], deg: number) => {
    const r = (deg * Math.PI) / 180;
    return hand.map((p) => ({ x: p.x * Math.cos(r) - p.y * Math.sin(r), y: p.x * Math.sin(r) + p.y * Math.cos(r) }));
  };
  const pose = (hands: Point[][]) => normalizePose(hands.map((h) => place(h, 800, 600, 1, 1600, 900)), 16 / 9)!;
  const two = pose([BASE, OTHER.map((p) => ({ x: p.x + 300, y: p.y }))]);
  const tilted = (deg: number) => pose([rotate(BASE, deg), rotate(OTHER.map((p) => ({ x: p.x + 300, y: p.y })), deg)]);

  it("is 0 for the same pose tilted up to 30 degrees either way", () => {
    expect(poseDistance(two, tilted(20))).toBeCloseTo(0, 5);
    expect(poseDistance(two, tilted(-30))).toBeCloseTo(0, 5);
  });

  it("counts a tilt past 30 degrees as a different pose", () => {
    expect(poseDistance(two, tilted(90))).toBeGreaterThan(0.3);
    expect(poseDistance(two, tilted(45))).toBeGreaterThan(poseDistance(two, tilted(35)));
    expect(poseDistance(two, tilted(35))).toBeGreaterThan(0.01);
  });
});
