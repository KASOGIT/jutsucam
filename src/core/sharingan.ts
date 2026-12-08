type Point = { x: number; y: number };
export type SharinganEye = { x: number; y: number; radius: number; alpha: number; contour: Point[] };

const FACE_POINTS_WITH_IRIS = 478;
// Each iris center (followed by its 4 ring points) with the eye contour that surrounds it.
const EYES: [number, number[]][] = [
  [468, [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7]],
  [473, [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398]],
];
const TOMOE_SPEED = 3 * Math.PI;
const MAX_STEP_MS = 100;
export const TOMOE_RING = 0.55;

export function sharinganEyes(landmarks: Point[], width: number, height: number, glow: number): SharinganEye[] {
  if (glow <= 0 || landmarks.length < FACE_POINTS_WITH_IRIS) return [];
  const px = (i: number) => ({ x: landmarks[i].x * width, y: landmarks[i].y * height });
  const alpha = Math.min(1, glow);
  return EYES.map(([center, contour]) => {
    const c = px(center);
    let ring = 0;
    for (let i = 1; i <= 4; i++) {
      const p = px(center + i);
      ring += Math.hypot(p.x - c.x, p.y - c.y);
    }
    return { x: c.x, y: c.y, radius: ring / 4, alpha, contour: contour.map(px) };
  });
}

export function createTomoeSpin() {
  let angle = 0;
  let lastMs: number | null = null;
  return {
    update(tMs: number, glow: number): number {
      if (lastMs !== null) angle += (glow * TOMOE_SPEED * Math.min(MAX_STEP_MS, Math.max(0, tMs - lastMs))) / 1000;
      lastMs = tMs;
      return angle;
    },
  };
}

export function tomoePoints(x: number, y: number, radius: number, angle: number): Point[] {
  return [0, 1, 2].map((k) => {
    const a = angle + (k * 2 * Math.PI) / 3;
    return { x: x + TOMOE_RING * radius * Math.cos(a), y: y + TOMOE_RING * radius * Math.sin(a) };
  });
}

// The tomoe whirl faster as they merge into the Mangekyō: triple speed halfway through, normal before and after.
export function spinRate(_glow: number, _morph: number): number {
  return 0;
}

// Three curved blades around the pupil, each a closed outline from the pupil out to a point near the iris rim.
export function pinwheelBlades(_x: number, _y: number, _radius: number, _angle: number): Point[][] {
  return [];
}
