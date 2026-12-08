import { describe, expect, it } from "vitest";
import { createRecorder } from "../src/core/recorder";
import type { HandFrame } from "../src/core/sealDetector";

const f = (n: number): HandFrame => ({ width: 1280, height: 720, hands: [{ score: n, landmarks: [] }] });

describe("recorder", () => {
  it("records nothing before start", () => {
    const r = createRecorder();
    expect(r.push(0, f(1))).toBeNull();
    r.start(100, 50);
    r.push(100, f(2));
    expect(r.push(150, f(3))?.frames.map((x) => x.t)).toEqual([0]);
  });

  it("keeps frames until the duration ends, with t relative to the start", () => {
    const r = createRecorder();
    r.start(1000, 100);
    expect(r.push(1000, f(1))).toBeNull();
    expect(r.push(1099, f(2))).toBeNull();
    const rec = r.push(1100, f(3));
    expect(rec).toEqual({
      frames: [
        { t: 0, w: 1280, h: 720, hands: [{ score: 1, landmarks: [] }] },
        { t: 99, w: 1280, h: 720, hands: [{ score: 2, landmarks: [] }] },
      ],
    });
  });

  it("hands the recording back once, then is idle until started again", () => {
    const r = createRecorder();
    r.start(0, 10);
    r.push(0, f(1));
    expect(r.push(10, f(2))).not.toBeNull();
    expect(r.push(20, f(3))).toBeNull();
    r.start(30, 10);
    r.push(35, f(4));
    expect(r.push(40, f(5))?.frames).toEqual([{ t: 5, w: 1280, h: 720, hands: [{ score: 4, landmarks: [] }] }]);
  });

  it("restarting while recording drops the frames already kept", () => {
    const r = createRecorder();
    r.start(0, 100);
    r.push(10, f(1));
    r.start(20, 100);
    r.push(30, f(2));
    expect(r.push(120, f(3))?.frames.map((x) => x.t)).toEqual([10]);
  });
});
