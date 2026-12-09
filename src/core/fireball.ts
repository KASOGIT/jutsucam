import type { Anchor, Point } from "./blade";
import type { JutsuId } from "./settings";
import { PUFF_MS } from "./smoke";
import { CHARGE_MS, type VanishState } from "./vanishStateMachine";

export type FireballStep = { face: boolean; charge: number; flight: number; burn: number; smoke: number; puffMs: number | null };
export type Ember = { start: Point; mouth: Point };

const FLIGHT_MS = 1500;
const BURN_MS = 3000;
const FIRE_FADE_MS = 600;
const SMOKE_MS = 2000;
const EMBER_MS = 500;
// The ball ends at this share of the frame diagonal, centred: it covers every corner.
const END_RADIUS = 0.75;
// Face mesh points: inner upper and lower lip, mouth corners.
const UPPER_LIP = 13;
const LOWER_LIP = 14;
const LEFT_CORNER = 61;
const RIGHT_CORNER = 291;
const MESH_POINTS = 478;

const ramp = (elapsed: number, duration: number) => Math.min(1, elapsed / duration);

// The face model runs only while charging: the mouth it leaves is where the ball starts.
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
      const off = { face: false, charge: 0, flight: 0, burn: 0, smoke: 0, puffMs: null };
      switch (state) {
        case "IDLE":
          return off;
        case "CHARGING":
          return { ...off, face: true, charge: ramp(elapsed, CHARGE_MS) };
        case "VANISH":
          return { ...off, flight: ramp(elapsed, FLIGHT_MS), burn: elapsed >= FLIGHT_MS ? 1 : 0 };
        case "VANISHED":
          return { ...off, flight: 1, burn: 1 };
        case "REAPPEAR":
          return {
            ...off,
            flight: 1,
            burn: Math.max(0, 1 - elapsed / FIRE_FADE_MS),
            smoke: Math.max(0, 1 - elapsed / SMOKE_MS),
            puffMs: elapsed < PUFF_MS ? elapsed : null,
          };
      }
    },
  };
}

export const autoEndMs = (jutsu: JutsuId): number | null => (jutsu === "fireball" ? BURN_MS : null);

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

export const headAim = (_landmarks: { x: number; y: number; z: number }[] | null, _width: number, _height: number): Aim | null => ({ x: NaN, y: NaN, turn: NaN });

export const castMode = (_aim: Aim | null): CastMode => "camera";

export const breathFire = (mouth: Anchor, _aim: Point, _width: number, _height: number, _u: number): { tip: Point; ball: Anchor } => ({ tip: mouth, ball: mouth });
