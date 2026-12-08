import type { HandFrame } from "./sealDetector";

export type HandLandmarkerLike = {
  landmarks: { x: number; y: number }[][];
  handedness: { score: number }[][];
};

export function toHandFrame(_result: HandLandmarkerLike, width: number, height: number): HandFrame {
  return { width, height, hands: [] };
}
