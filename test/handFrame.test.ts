import { describe, expect, it } from "vitest";
import { toHandFrame } from "../src/core/handFrame";

const lm = (x: number, y: number) => ({ x, y, z: 0.5, visibility: 0 });

describe("toHandFrame", () => {
  it("keeps the frame size and reports no hands for an empty result", () => {
    expect(toHandFrame({ landmarks: [], handedness: [] }, 1280, 720)).toEqual({ width: 1280, height: 720, hands: [] });
  });

  it("pairs each hand's landmarks with its first handedness category score, dropping z", () => {
    const frame = toHandFrame(
      {
        landmarks: [[lm(0.1, 0.2), lm(0.3, 0.4)], [lm(0.5, 0.6)]],
        handedness: [[{ score: 0.6 }, { score: 0.9 }], [{ score: 0.42 }]],
      },
      640,
      480,
    );
    expect(frame).toEqual({
      width: 640,
      height: 480,
      hands: [
        { score: 0.6, landmarks: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }] },
        { score: 0.42, landmarks: [{ x: 0.5, y: 0.6 }] },
      ],
    });
  });

  it("scores a hand with no handedness entry as 0", () => {
    expect(toHandFrame({ landmarks: [[lm(0, 0)]], handedness: [] }, 1, 1).hands[0].score).toBe(0);
  });
});
