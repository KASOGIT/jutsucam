import type { Anchor } from "./blade";
import type { FireballStep } from "./fireball";

export type Rgb = [number, number, number];
export type FireLight = { x: number; y: number; radius: number; intensity: number };

// Fire instances for the GL compositor: x, y, r (px, y down), alpha, kind, progress.
export const FIRE_FLOATS = 6;
export const FIRE_KIND = { ball: 0, burst: 1, ring: 2, smoke: 3 } as const;
// Flame colour by temperature, cool edge to hot core. The fire shader is built from these stops.
export const FIRE_RAMP: [number, Rgb][] = [
  [0, [0.25, 0.03, 0]],
  [0.35, [0.9, 0.25, 0.02]],
  [0.6, [1, 0.55, 0.1]],
  [0.8, [1, 0.85, 0.4]],
  [1, [1, 0.98, 0.9]],
];
const LIGHT_REACH = 4;
const LIGHT_MAX = 0.6;
const LIGHT_FULL = 0.1;

export function fireColor(t: number): Rgb {
  const x = Math.min(1, Math.max(0, t));
  for (let i = 1; i < FIRE_RAMP.length; i++) {
    const [t1, c1] = FIRE_RAMP[i];
    if (x > t1) continue;
    const [t0, c0] = FIRE_RAMP[i - 1];
    const k = (x - t0) / (t1 - t0);
    return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
  }
  return FIRE_RAMP[0][1];
}

// The orange light the ball throws on the person and the room: full strength once it is a tenth of the frame tall.
export const fireLight = (ball: Anchor, alpha: number, height: number): FireLight => ({
  x: ball.x,
  y: ball.y,
  radius: LIGHT_REACH * ball.r,
  intensity: LIGHT_MAX * alpha * Math.min(1, ball.r / (LIGHT_FULL * height)),
});

// The jet: n balls on the line from the mouth to the jet ball, growing from 0.3 of the mouth to half the ball.
export function streamBalls(mouth: Anchor, ball: Anchor, n: number): Anchor[] {
  const r0 = 0.3 * mouth.r;
  const r1 = 0.5 * ball.r;
  return Array.from({ length: n }, (_, i) => {
    const f = n > 1 ? i / (n - 1) : 0;
    return { x: mouth.x + (ball.x - mouth.x) * f, y: mouth.y + (ball.y - mouth.y) * f, r: r0 + (r1 - r0) * f };
  });
}

export const shockRing = (centre: Anchor, p: number): Anchor & { alpha: number } => ({ x: centre.x, y: centre.y, r: centre.r * (0.5 + 1.5 * p), alpha: (1 - p) ** 2 });

// The frames that draw fire, for the fire timing.
export const fireActive = (step: FireballStep): boolean => step.charge > 0 || (step.jet > 0 && step.burst < 1) || step.smoke > 0 || step.puffMs !== null;
