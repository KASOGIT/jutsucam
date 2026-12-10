import type { Anchor, Point } from "./blade";
import type { JutsuId } from "./settings";
import { PUFF_MS } from "./smoke";
import { CHARGE_MS, type VanishState } from "./vanishStateMachine";

export type FireballStep = { face: boolean; charge: number; jet: number; flight: number; burst: number; smoke: number; puffMs: number | null };
export type Ember = { start: Point; mouth: Point };

// The cast: the jet grows, the ball detaches and flies, then bursts; all inside the 2.5 s VANISH.
const JET_MS = 800;
const FLIGHT_MS = 600;
const BURST_MS = 1100;
const SMOKE_MS = 1500;
const EMBER_MS = 500;
// The ball ends at this share of the frame diagonal, centred: it covers every corner.
const END_RADIUS = 0.75;
// Face mesh points: inner upper and lower lip, mouth corners.
const UPPER_LIP = 13;
const LOWER_LIP = 14;
const LEFT_CORNER = 61;
const RIGHT_CORNER = 291;
const MESH_POINTS = 478;

const ramp = (elapsed: number, duration: number) => Math.min(1, Math.max(0, elapsed / duration));

// The face model runs through the charge, the jet and the flight: the mouth and the head aim steer the fire.
export function createFireballController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): FireballStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const elapsed = tMs - enteredMs;
      const off = { face: false, charge: 0, jet: 0, flight: 0, burst: 0, smoke: 0, puffMs: null };
      const done = { ...off, jet: 1, flight: 1, burst: 1 };
      switch (state) {
        case "IDLE":
          return off;
        case "CHARGING":
          return { ...off, face: true, charge: ramp(elapsed, CHARGE_MS) };
        case "VANISH":
          return {
            ...off,
            face: elapsed < JET_MS + FLIGHT_MS,
            jet: ramp(elapsed, JET_MS),
            flight: ramp(elapsed - JET_MS, FLIGHT_MS),
            burst: ramp(elapsed - JET_MS - FLIGHT_MS, BURST_MS),
          };
        case "VANISHED":
          return done;
        case "REAPPEAR":
          return { ...done, smoke: Math.max(0, 1 - elapsed / SMOKE_MS), puffMs: elapsed < PUFF_MS ? elapsed : null };
      }
    },
  };
}

// Self-ending jutsus: the fireball's burst goes straight on to the smoke.
// The reaper seal holds the drained person 3 s.
export const autoEndMs = (jutsu: JutsuId): number | null => (jutsu === "fireball" ? 0 : jutsu === "reaperSeal" ? 3000 : null);

export function mouthAnchor(landmarks: Point[] | null, width: number, height: number): Anchor | null {
  if (!landmarks || landmarks.length < MESH_POINTS) return null;
  const up = landmarks[UPPER_LIP];
  const low = landmarks[LOWER_LIP];
  const left = landmarks[LEFT_CORNER];
  const right = landmarks[RIGHT_CORNER];
  return {
    x: ((up.x + low.x) / 2) * width,
    y: ((up.y + low.y) / 2) * height,
    r: Math.hypot((right.x - left.x) * width, (right.y - left.y) * height),
  };
}

export const launchPoint = (last: Anchor | null, width: number, height: number): Anchor => last ?? { x: width / 2, y: 0.6 * height, r: 0.08 * width };

// u from 0 (at the mouth) to 1 (centred, covering the frame); the size grows geometrically, which reads
// as the ball coming at the camera, and the centre drifts in step with it.
export function fireballBall(origin: Anchor, width: number, height: number, u: number): Anchor {
  const r1 = END_RADIUS * Math.hypot(width, height);
  // A degenerate mouth (zero width) would make the growth NaN.
  const r0 = Math.max(1, origin.r);
  const r = r0 * Math.pow(r1 / r0, u);
  const k = (r - r0) / (r1 - r0);
  return { x: origin.x + (width / 2 - origin.x) * k, y: origin.y + (height / 2 - origin.y) * k, r };
}

export function emberFrame(ember: Ember, ageMs: number): { x: number; y: number; alpha: number } | null {
  if (ageMs < 0 || ageMs >= EMBER_MS) return null;
  const u = ageMs / EMBER_MS;
  return {
    x: ember.start.x + (ember.mouth.x - ember.start.x) * u * u,
    y: ember.start.y + (ember.mouth.y - ember.start.y) * u * u,
    alpha: u,
  };
}

export type Aim = { x: number; y: number; turn: number };
export type CastMode = "camera" | "side";

const SIDE_TURN = 0.35;
const REACH = 0.2;
const JET_BALL = 0.12;
const FLY_BALL = 0.2;

// Face normal from the cheeks (234 -> 454) and the forehead-to-chin line (10 -> 152), turned toward the camera.
// Its image-plane part is where the head points; its length is how far the face is turned off the camera axis.
export function headAim(landmarks: { x: number; y: number; z: number }[] | null, width: number, height: number): Aim | null {
  if (!landmarks || landmarks.length < MESH_POINTS) return null;
  const p = (i: number) => ({ x: landmarks[i].x * width, y: landmarks[i].y * height, z: landmarks[i].z * width });
  const [l, r, top, chin] = [p(234), p(454), p(10), p(152)];
  const a = { x: r.x - l.x, y: r.y - l.y, z: r.z - l.z };
  const b = { x: chin.x - top.x, y: chin.y - top.y, z: chin.z - top.z };
  let n = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
  if (n.z > 0) n = { x: -n.x, y: -n.y, z: -n.z };
  const len = Math.hypot(n.x, n.y, n.z);
  if (len === 0) return null;
  const turn = Math.hypot(n.x, n.y) / len;
  const side = Math.hypot(n.x, n.y);
  return side === 0 ? { x: 0, y: 0, turn } : { x: n.x / side, y: n.y / side, turn };
}

// Yaw only: a laptop camera below the eyes reads as a head tilted up, which must not cast sideways.
export const castMode = (aim: Aim | null): CastMode => (aim !== null && aim.turn * Math.abs(aim.x) >= SIDE_TURN ? "side" : "camera");

// The jet shoots out fast (ease out) while the ball at its tip swells late (ease in).
export function breathFire(mouth: Anchor, aim: Point, width: number, height: number, u: number): { tip: Point; ball: Anchor } {
  const reach = REACH * Math.hypot(width, height) * (1 - (1 - u) ** 2);
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const tip = { x: clamp(mouth.x + aim.x * reach, width), y: clamp(mouth.y + aim.y * reach, height) };
  const r0 = 0.5 * mouth.r;
  return { tip, ball: { ...tip, r: r0 + (JET_BALL * height - r0) * u * u } };
}

// Where a ray from inside the frame leaves it.
export function edgePoint(from: Point, dir: Point, width: number, height: number): Point {
  const hits = [
    dir.x < 0 ? -from.x / dir.x : dir.x > 0 ? (width - from.x) / dir.x : Infinity,
    dir.y < 0 ? -from.y / dir.y : dir.y > 0 ? (height - from.y) / dir.y : Infinity,
  ];
  const t = Math.min(...hits);
  return Number.isFinite(t) ? { x: from.x + dir.x * t, y: from.y + dir.y * t } : from;
}

// The detached ball speeds up (ease in) toward the edge while it grows.
export const detachedBall = (start: Anchor, end: Point, height: number, u: number): Anchor => ({
  x: start.x + (end.x - start.x) * u * u,
  y: start.y + (end.y - start.y) * u * u,
  r: start.r + (FLY_BALL * height - start.r) * u,
});

export const burstFrame = (centre: Anchor, p: number) => ({ x: centre.x, y: centre.y, r: centre.r * (1 + 2 * p), alpha: Math.max(0, 1 - p) });
