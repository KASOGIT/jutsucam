import type { Anchor, Point, Spark } from "./blade";

// The blade's throw: point with the index and hold, and it goes along the finger.
const INDEX_OUT = 1.15;
const HOLD_MS = 1500;
const GAP_MS = 150;
const COOLDOWN_MS = 1000;
const AIM_EASE = 0.3;
const BURST_SPREAD = 0.35;

export function pointingDir(hand: Point[], width: number, height: number): Point | null {
  const px = (i: number) => ({ x: hand[i].x * width, y: hand[i].y * height });
  const wrist = px(0);
  const reach = (i: number) => Math.hypot(px(i).x - wrist.x, px(i).y - wrist.y);
  if (reach(8) <= INDEX_OUT * reach(6)) return null;
  const curled = [[10, 12], [14, 16], [18, 20]].filter(([pip, tip]) => reach(tip) < reach(pip)).length;
  if (curled < 2) return null;
  const k = px(5);
  const t = px(8);
  const len = Math.hypot(t.x - k.x, t.y - k.y);
  return len > 0 ? { x: (t.x - k.x) / len, y: (t.y - k.y) / len } : null;
}

export function createThrowCharge() {
  let startMs: number | null = null;
  let lastMs = 0;
  let readyMs = -Infinity;
  let aim: Point = { x: 0, y: -1 };
  return {
    update(dir: Point | null, tMs: number): { charge: number; fired: Point | null } {
      if (startMs !== null && tMs - lastMs > GAP_MS) startMs = null;
      if (!dir || tMs < readyMs) return { charge: startMs === null ? 0 : (lastMs - startMs) / HOLD_MS, fired: null };
      if (startMs === null) {
        startMs = tMs;
        aim = dir;
      } else aim = { x: aim.x + (dir.x - aim.x) * AIM_EASE, y: aim.y + (dir.y - aim.y) * AIM_EASE };
      lastMs = tMs;
      if (tMs - startMs < HOLD_MS) return { charge: (tMs - startMs) / HOLD_MS, fired: null };
      startMs = null;
      readyMs = tMs + COOLDOWN_MS;
      const len = Math.hypot(aim.x, aim.y) || 1;
      return { charge: 0, fired: { x: aim.x / len, y: aim.y / len } };
    },
    reset() {
      startMs = null;
      readyMs = -Infinity;
    },
  };
}

export function throwSparks(anchor: Anchor, dir: Point, count: number, rand: () => number): Spark[] {
  const base = Math.atan2(dir.y, dir.x);
  const sparks: Spark[] = [];
  for (let i = 0; i < count; i++) {
    const angle = base + (rand() * 2 - 1) * BURST_SPREAD;
    const speed = (anchor.r / 100) * (0.6 + 0.6 * rand());
    sparks.push({ x0: anchor.x, y0: anchor.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
  }
  return sparks;
}
