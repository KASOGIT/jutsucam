import type { Point } from "./blade";
import type { SharinganEye } from "./sharingan";
import type { VanishState } from "./vanishStateMachine";

export type VortexStep = { face: boolean; mask: number; plate: number; dark: number; twist: number; ribbons: number; dot: number; lines: number; blades: number; swirl: number };
export type Pivot = { x: number; y: number; radius: number };

const OFF: VortexStep = { face: false, mask: 0, plate: 0, dark: 0, twist: 0, ribbons: 0, dot: 0, lines: 0, blades: 0, swirl: 0 };
const GONE: VortexStep = { ...OFF, mask: 1, plate: 1, dark: 1, twist: 1, ribbons: 1 };
// CHARGING: the mask fades in. VANISH: the room goes under the person, who twists into ribbons and is sucked
// into a dot at the eye while ink lines and blades whirl and the room swirls. REAPPEAR runs it back.
const MASK_IN_MS = 600;
const PLATE_MS = 200;
const TWIST_AT = 200;
const TWIST_MS = 1000;
const DOT_MS = 300;
const LINES_OUT_AT = 1500;
const BLADES_OUT_AT = 1300;
const FADE_MS = 300;
const SWIRL_SETTLE_MS = 900;
const BACK_AT = 300;
const LIVE_AT = 1300;
const OUT_AT = 1600;
const OUT_MS = 400;
// The ribbons: 5 spiral arms, wound by 1.2 radians per e-fold of radius, with a soft edge.
export const RIBBON = { arms: 5, wind: 1.2, soft: 0.15 };
const ARMS = RIBBON.arms;
const WIND = RIBBON.wind;
const SOFT = RIBBON.soft;
// The face oval landmarks, clockwise from the forehead; the chin and its two neighbours sharpen the mask.
const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const CHIN = 152;
const CHIN_SIDES = [377, 148];
const CHIN_DROP = 0.08;

const ramp = (elapsed: number, duration: number) => Math.min(1, Math.max(0, elapsed / duration));

export function createVortexController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): VortexStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const e = tMs - enteredMs;
      switch (state) {
        case "IDLE":
          return OFF;
        case "CHARGING":
          return { ...OFF, face: true, mask: ramp(e, MASK_IN_MS) };
        case "VANISH": {
          const twist = ramp(e - TWIST_AT, TWIST_MS);
          const sucked = TWIST_AT + TWIST_MS;
          return {
            face: false,
            mask: 1,
            plate: ramp(e, PLATE_MS),
            dark: e < TWIST_AT ? 0.5 * ramp(e, PLATE_MS) : 0.5 + 0.5 * twist,
            twist,
            ribbons: twist,
            dot: e < sucked ? ramp(e - TWIST_AT, DOT_MS) : 1 - ramp(e - sucked, DOT_MS),
            lines: Math.min(ramp(e, PLATE_MS), 1 - ramp(e - LINES_OUT_AT, FADE_MS)),
            blades: Math.min(ramp(e - TWIST_AT, PLATE_MS), 1 - ramp(e - BLADES_OUT_AT, FADE_MS)),
            swirl: e < sucked ? ramp(e, sucked) : 1 - ramp(e - sucked, SWIRL_SETTLE_MS),
          };
        }
        case "VANISHED":
          return GONE;
        case "REAPPEAR": {
          const twist = e < BACK_AT ? 1 : 1 - ramp(e - BACK_AT, TWIST_MS);
          const around = Math.min(ramp(e, BACK_AT), 1 - ramp(e - OUT_AT, OUT_MS));
          return {
            face: true,
            mask: 1 - ramp(e - OUT_AT, OUT_MS),
            plate: 1 - ramp(e - LIVE_AT, FADE_MS),
            dark: twist,
            twist,
            ribbons: twist,
            // The dot closes over the last 300 ms of the untwist.
            dot: e < BACK_AT ? ramp(e, BACK_AT) : 1 - ramp(e - (LIVE_AT - DOT_MS), DOT_MS),
            lines: around,
            blades: around,
            swirl: around,
          };
        }
      }
    },
  };
}

// The point a destination pixel samples: turned about the centre by angle x (1 - r/R)^2 and, with pinch, read
// from further out, so the image winds and is pulled into the centre. Unchanged at and beyond R.
export function twirl(p: Point, c: Point, radius: number, angle: number, pinch: number): Point {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const r = Math.hypot(dx, dy);
  if (r === 0 || r >= radius) return p;
  const f = (1 - r / radius) ** 2;
  const turn = angle * f;
  const scale = 1 + (pinch * f) / (1 - pinch);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return { x: c.x + (dx * cos - dy * sin) * scale, y: c.y + (dx * sin + dy * cos) * scale };
}

// How much of the person survives at an offset from the pivot as the ribbons thin out (threshold 0 to 1).
export function ribbonAlpha(dx: number, dy: number, threshold: number): number {
  const r = Math.max(1e-6, Math.hypot(dx, dy));
  const band = 0.5 + 0.5 * Math.cos(ARMS * (Math.atan2(dy, dx) + WIND * Math.log(r)));
  return Math.min(1, Math.max(0, (band - threshold + SOFT * (1 - threshold)) / SOFT));
}

// The vortex turns about the person's own left eye, the second of sharinganEyes (iris 473).
export function pickPivot(eyes: SharinganEye[]): Pivot | null {
  if (eyes.length < 2) return null;
  const { x, y, radius } = eyes[1];
  return { x, y, radius };
}

export function spiralPoints(c: Point, inner: number, outer: number, turns: number, steps: number, phase = 0): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const r = inner + (outer - inner) * u;
    const a = phase + 2 * Math.PI * turns * u;
    return { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) };
  });
}

// The mask's edge: the face oval with the chin drawn down into a point.
export function maskOutline(landmarks: Point[]): Point[] {
  const ys = FACE_OVAL.map((i) => landmarks[i].y);
  const drop = CHIN_DROP * (Math.max(...ys) - Math.min(...ys));
  return FACE_OVAL.map((i) => {
    const p = landmarks[i];
    const down = i === CHIN ? drop : CHIN_SIDES.includes(i) ? drop / 2 : 0;
    return down ? { x: p.x, y: p.y + down } : p;
  });
}

export type VortexParams = { roomR: number; roomTurn: number; roomAlpha: number; waveK: number; wavePhase: number; waveTurn: number; waveLight: number; personR: number; personTurn: number; pinch: number; shade: number; ribbons: number; core: number };

// The warp's shape: the room swirls inside 0.75 of the diagonal with a rippling wave and pale bands; the
// person twirls inside 1.5 diagonals, pinched toward the eye and darkened.
const ROOM_SWIRL_R = 0.75;
const ROOM_SWIRL_TURN = 4.5;
const WAVE_LENGTH = 0.08;
const WAVE_TURN = 0.25;
const WAVE_LIGHT = 0.28;
const WAVE_SPEED = 0.006;
const PERSON_SWIRL_R = 1.5;
const PERSON_PINCH = 0.97;
const PERSON_DARK = 0.85;

export function vortexParams(step: VortexStep, tMs: number, width: number, height: number): VortexParams {
  const diag = Math.hypot(width, height);
  return {
    roomR: ROOM_SWIRL_R * diag,
    roomTurn: ROOM_SWIRL_TURN * step.swirl,
    // The swirled copy fades in with the swirl, so it does not pop off over the sharp plate when the swirl ends.
    roomAlpha: Math.min(1, 4 * step.swirl),
    waveK: (2 * Math.PI) / (WAVE_LENGTH * diag),
    wavePhase: WAVE_SPEED * tMs,
    waveTurn: WAVE_TURN * step.swirl,
    waveLight: WAVE_LIGHT * step.swirl,
    personR: PERSON_SWIRL_R * diag,
    personTurn: 4 * Math.PI * step.twist,
    pinch: PERSON_PINCH * step.twist,
    shade: 1 - PERSON_DARK * step.dark,
    ribbons: step.ribbons,
    core: step.dot,
  };
}

// The point a room pixel samples: turned about the centre, more near it, rippling in rings with the wave.
export function roomSwirl(p: Point, c: Point, radius: number, turn: number, waveTurn: number, waveK: number, phase: number): Point {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const r = Math.hypot(dx, dy);
  if (r === 0 || r >= radius) return p;
  const near = 1 - r / radius;
  const a = (turn + waveTurn * Math.sin(r * waveK - phase)) * near * near;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}
