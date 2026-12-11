import { CHARGE_MS, type VanishState } from "./vanishStateMachine";
import { mulberry32 } from "./random";

export type Point = { x: number; y: number };
export type Anchor = { x: number; y: number; r: number };
export type BladeStep = { hands: boolean; power: number; dim: number };
export type Spark = { x0: number; y0: number; vx: number; vy: number };

const CHARGE_POWER = 0.4;
const IGNITE_MS = 300;
const FADE_MS = 400;
const HOLD_MS = 300;
const EASE = 0.5;
const ARCS = 6;
const ARC_STEPS = 6;
const SPARK_MS = 600;
// px per ms squared: a spark thrown up comes back down within its life.
const GRAVITY = 0.0012;
const PALM = [0, 5, 9, 13, 17];

const ramp = (elapsed: number, duration: number) => Math.min(1, elapsed / duration);

export function createBladeController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): BladeStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const elapsed = tMs - enteredMs;
      switch (state) {
        case "IDLE":
          return { hands: false, power: 0, dim: 0 };
        case "CHARGING":
          return { hands: true, power: CHARGE_POWER * ramp(elapsed, CHARGE_MS), dim: ramp(elapsed, CHARGE_MS) };
        case "VANISH":
          return { hands: true, power: CHARGE_POWER + (1 - CHARGE_POWER) * ramp(elapsed, IGNITE_MS), dim: 1 };
        case "VANISHED":
          return { hands: true, power: 1, dim: 1 };
        case "REAPPEAR": {
          const left = 1 - ramp(elapsed, FADE_MS);
          return { hands: left > 0, power: left, dim: left };
        }
      }
    },
  };
}

export function bladeAnchor(hands: Point[][], width: number, height: number): Anchor | null {
  let best: Anchor | null = null;
  for (const hand of hands) {
    const x = (PALM.reduce((s, i) => s + hand[i].x, 0) / PALM.length) * width;
    const y = (PALM.reduce((s, i) => s + hand[i].y, 0) / PALM.length) * height;
    const r = Math.hypot((hand[9].x - hand[0].x) * width, (hand[9].y - hand[0].y) * height);
    if (!best || y < best.y) best = { x, y, r };
  }
  return best;
}

export function createAnchorSmoother() {
  let last: Anchor | null = null;
  let seenMs = 0;
  return {
    update(anchor: Anchor | null, tMs: number): Anchor | null {
      if (!anchor) {
        if (last && tMs - seenMs > HOLD_MS) last = null;
        return last;
      }
      last = last
        ? { x: last.x + (anchor.x - last.x) * EASE, y: last.y + (anchor.y - last.y) * EASE, r: last.r + (anchor.r - last.r) * EASE }
        : anchor;
      seenMs = tMs;
      return last;
    },
    reset() {
      last = null;
    },
  };
}


// Jagged arcs from the palm; the jitter is across the arc, so its end stays at the drawn length.
export function handArcs(anchor: Anchor, seed: number): Point[][] {
  const rand = mulberry32(seed);
  const arcs: Point[][] = [];
  for (let i = 0; i < ARCS; i++) {
    const angle = rand() * Math.PI * 2;
    const len = anchor.r * (1.5 + 1.5 * rand());
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const arc: Point[] = [{ x: anchor.x, y: anchor.y }];
    for (let k = 1; k <= ARC_STEPS; k++) {
      const along = (len * k) / ARC_STEPS;
      const side = k === ARC_STEPS ? 0 : (rand() - 0.5) * anchor.r * 0.5;
      arc.push({ x: anchor.x + ux * along - uy * side, y: anchor.y + uy * along + ux * side });
    }
    arcs.push(arc);
  }
  return arcs;
}

export function spawnSparks(anchor: Anchor, count: number, rand: () => number): Spark[] {
  const sparks: Spark[] = [];
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2;
    // px per ms, scaled to the hand so a far hand throws smaller sparks.
    const speed = (anchor.r / 100) * (0.2 + 0.4 * rand());
    sparks.push({ x0: anchor.x, y0: anchor.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
  }
  return sparks;
}

// A spark's streak: where it was tailMs ago (no earlier than its birth) to where it is now.
export function sparkTail(spark: Spark, ageMs: number, tailMs: number): { x0: number; y0: number; x1: number; y1: number; alpha: number } | null {
  return null;
}

export function sparkFrame(spark: Spark, ageMs: number): { x: number; y: number; alpha: number } | null {
  if (ageMs < 0 || ageMs >= SPARK_MS) return null;
  return {
    x: spark.x0 + spark.vx * ageMs,
    y: spark.y0 + spark.vy * ageMs + 0.5 * GRAVITY * ageMs * ageMs,
    alpha: 1 - ageMs / SPARK_MS,
  };
}

// Clasped hands part beyond 2.5 hand sizes between palms and clasp again within 1.5 (the gap stops flicker).
const PARTED = 2.5;
const CLASPED = 1.5;
// A single hand while clasped is followed only after this long: the other may just be lost for a frame.
const ALONE_MS = 200;

// The blade sits between the clasped hands (at the start and for the ending seal) and on the raised hand
// once they part (bladeAnchor alone flips between two overlapping palms, which looked glitchy).
export function createBladeAnchor() {
  let clasped = true;
  let aloneSinceMs: number | null = null;
  return {
    update(hands: Point[][], width: number, height: number, tMs: number, gesture: boolean): Anchor | null {
      if (hands.length === 0) return null;
      if (hands.length === 1) {
        if (!clasped) return bladeAnchor(hands, width, height);
        aloneSinceMs ??= tMs;
        if (tMs - aloneSinceMs < ALONE_MS) return null;
        clasped = false;
        return bladeAnchor(hands, width, height);
      }
      aloneSinceMs = null;
      const [a, b] = hands.slice(0, 2).map((hand) => bladeAnchor([hand], width, height)!);
      const apart = Math.hypot(a.x - b.x, a.y - b.y) / ((a.r + b.r) / 2);
      // A held recorded gesture (the ending seal) counts as clasped: palms of a real clasp can read far apart.
      clasped = gesture || (clasped ? apart <= PARTED : apart <= CLASPED);
      if (!clasped) return bladeAnchor(hands, width, height);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, r: (a.r + b.r) / 2 };
    },
    reset() {
      clasped = true;
      aloneSinceMs = null;
    },
  };
}
