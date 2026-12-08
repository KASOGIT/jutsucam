// Glow radius as a multiple of the iris radius: wide enough to read as light, not as a red pupil.
export const GLOW_SCALE = 3;

const LEFT_IRIS = 468;
const RIGHT_IRIS = 473;
const FACE_POINTS_WITH_IRIS = 478;

export type GlowSpot = { x: number; y: number; radius: number; alpha: number };

type Point = { x: number; y: number };

// One red spot per iris from normalized face landmarks; each iris center is followed by its 4 ring points.
export function irisGlow(landmarks: Point[], width: number, height: number, glow: number): GlowSpot[] {
  if (glow <= 0 || landmarks.length < FACE_POINTS_WITH_IRIS) return [];
  const alpha = Math.min(1, glow);
  return [LEFT_IRIS, RIGHT_IRIS].map((center) => {
    const x = landmarks[center].x * width;
    const y = landmarks[center].y * height;
    let ring = 0;
    for (let i = 1; i <= 4; i++) ring += Math.hypot(landmarks[center + i].x * width - x, landmarks[center + i].y * height - y);
    return { x, y, radius: (ring / 4) * GLOW_SCALE, alpha };
  });
}

// Frames seen in the last second.
export function createFpsCounter() {
  const times: number[] = [];
  return {
    tick(tMs: number): number {
      times.push(tMs);
      while (times[0] <= tMs - 1000) times.shift();
      return times.length;
    },
  };
}
