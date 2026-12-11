import type { CrowFrame } from "./crows";

export type PuffParticle = { x0: number; y0: number; vx: number; vy: number; size: number; spin: number; heading: number; roll: number };
export const SMOKE_FRAME = 14;
export const PUFF_MS = 700;
const COUNT = 24;
const FADE_IN = 0.08;

// Particles start inside the radius and drift out by up to one more radius, rising a little.
export function spawnPuff(cx: number, cy: number, radius: number, rand: () => number): PuffParticle[] {
  const puff: PuffParticle[] = [];
  for (let i = 0; i < COUNT; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * radius * 0.6;
    const out = radius * (0.4 + 0.6 * rand());
    puff.push({
      x0: cx + Math.cos(a) * r,
      y0: cy + Math.sin(a) * r,
      vx: Math.cos(a) * out,
      vy: Math.sin(a) * out - radius * 0.2,
      size: radius * (0.5 + 0.4 * rand()),
      spin: (rand() - 0.5) * 2,
      heading: rand() * Math.PI * 2,
      // Flattened by its own share, so no two stamps look alike.
      roll: 0.7 * rand(),
    });
  }
  return puff;
}

export function puffFrame(p: PuffParticle, ageMs: number): CrowFrame | null {
  if (ageMs < 0 || ageMs >= PUFF_MS) return null;
  const k = ageMs / PUFF_MS;
  // Eases out: fast burst, slow drift.
  const move = 1 - (1 - k) * (1 - k);
  const alpha = Math.min(1, k / FADE_IN) * (1 - k) ** 2;
  return { x: p.x0 + p.vx * move, y: p.y0 + p.vy * move, size: p.size * (0.6 + 0.9 * move), heading: p.heading + p.spin * k, alpha, frame: SMOKE_FRAME, roll: p.roll };
}
