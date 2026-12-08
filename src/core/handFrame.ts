export type Point = { x: number; y: number };
export type Hand = { score: number; landmarks: Point[] };
export type HandFrame = { width: number; height: number; hands: Hand[] };

export type HandLandmarkerLike = {
  landmarks: { x: number; y: number }[][];
  handedness: { score: number }[][];
};

// The handedness score is the left/right confidence, not presence: hands below the landmarker's
// minHandPresenceConfidence are already absent from the result.
export function toHandFrame(result: HandLandmarkerLike, width: number, height: number): HandFrame {
  return {
    width,
    height,
    hands: result.landmarks.map((points, i) => ({
      score: result.handedness[i]?.[0]?.score ?? 0,
      landmarks: points.map(({ x, y }) => ({ x, y })),
    })),
  };
}
