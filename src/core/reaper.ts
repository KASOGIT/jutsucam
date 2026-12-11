import type { Point } from "./blade";
import type { Box } from "./clones";
import type { VanishState } from "./vanishStateMachine";

export type ReaperStep = { mood: number; spectre: number; eyes: number; arm: number; soul: number; swallow: number; drain: number; outline: number };
// The chin (landmark 152) and the face height, in the same units as the person box.
export type ReaperFace = { chinX: number; chinY: number; height: number };
// side: +1 when the spectre stands on the right of the person, -1 on the left.
export type ReaperAnchors = { chest: Point; hood: Point; height: number; side: number };

const OFF: ReaperStep = { mood: 0, spectre: 0, eyes: 0, arm: 0, soul: 0, swallow: 0, drain: 0, outline: 0 };
const SEALED: ReaperStep = { mood: 1, spectre: 1, eyes: 1, arm: 0, soul: 1, swallow: 1, drain: 1, outline: 1 };
// CHARGING: the room goes cold. VANISH: the spectre rises behind the person and opens its eyes, its arm
// reaches into the chest, pulls the soul up into the hood as the person drains, and swallows it.
// VANISHED holds the drained person (autoEndMs). REAPPEAR runs it back.
const CHARGE_MS = 1000;
const RISE_MS = 800;
const EYES_AT = 500;
const EYES_MS = 300;
const ARM_MS = 600;
const PULL_AT = 1400;
const PULL_MS = 800;
const SWALLOW_AT = 2200;
const SWALLOW_MS = 300;
const OUTLINE_AT = 2000;
const OUTLINE_MS = 500;
// REAPPEAR.
const EYES_OUT_MS = 400;
const SOUL_BACK_MS = 1200;
const SWALLOW_OUT_MS = 200;
const SPECTRE_OUT_AT = 600;
const SPECTRE_OUT_MS = 1000;
const COLOUR_AT = 800;
const COLOUR_MS = 1200;
const OUTLINE_OUT_MS = 600;
const MOOD_OUT_AT = 1200;
const MOOD_OUT_MS = 800;
// Anchors: the chest below the chin (or down the person box); the spectre beside the head, on the roomier
// side of the frame, its hood at eye height (or near the box top) and kept inside the frame.
const CHEST_BELOW_CHIN = 1.2;
const CHEST_DOWN_BOX = 0.35;
const SPECTRE_HEIGHT = 1.2;
export const HOOD_WIDTH = 0.17;
const HOOD_ASIDE = 0.45;
const HOOD_ABOVE_CHIN = 0.6;
const HOOD_DOWN_BOX = 0.12;
const HOOD_MARGIN_X = 1.4;
const HOOD_MARGIN_TOP = 1.3;
// The soul's path bows sideways by a quarter of its length.
const BOW = 0.25;

const ramp = (elapsed: number, duration: number) => Math.min(1, Math.max(0, elapsed / duration));

export function createReaperController() {
  let state: VanishState = "IDLE";
  let enteredMs = 0;
  return {
    update(next: VanishState, tMs: number): ReaperStep {
      if (next !== state) {
        state = next;
        enteredMs = tMs;
      }
      const e = tMs - enteredMs;
      switch (state) {
        case "IDLE":
          return OFF;
        case "CHARGING":
          return { ...OFF, mood: ramp(e, CHARGE_MS) };
        case "VANISH":
          return {
            mood: 1,
            spectre: ramp(e, RISE_MS),
            eyes: ramp(e - EYES_AT, EYES_MS),
            arm: e < PULL_AT ? ramp(e - RISE_MS, ARM_MS) : 1 - ramp(e - SWALLOW_AT, SWALLOW_MS),
            soul: ramp(e - PULL_AT, PULL_MS),
            swallow: ramp(e - SWALLOW_AT, SWALLOW_MS),
            drain: ramp(e - PULL_AT, PULL_MS),
            outline: ramp(e - OUTLINE_AT, OUTLINE_MS),
          };
        case "VANISHED":
          return SEALED;
        case "REAPPEAR":
          return {
            mood: 1 - ramp(e - MOOD_OUT_AT, MOOD_OUT_MS),
            spectre: 1 - ramp(e - SPECTRE_OUT_AT, SPECTRE_OUT_MS),
            eyes: 1 - ramp(e, EYES_OUT_MS),
            arm: 0,
            soul: 1 - ramp(e, SOUL_BACK_MS),
            swallow: 1 - ramp(e, SWALLOW_OUT_MS),
            drain: 1 - ramp(e - COLOUR_AT, COLOUR_MS),
            outline: 1 - ramp(e - COLOUR_AT, OUTLINE_OUT_MS),
          };
      }
    },
  };
}

// Where the arm reaches and the soul leaves (chest), where the soul goes (hood) and how tall the spectre is.
// In pixels. A hood above the head would leave the frame in a normal webcam shot, so it stands beside it.
export function reaperAnchors(face: ReaperFace | null, box: Box | null, frameW: number, _frameH: number): ReaperAnchors | null {
  if (!box) return null;
  const boxW = box.x1 - box.x0;
  const boxH = box.y1 - box.y0;
  const cx = (box.x0 + box.x1) / 2;
  const chest = face ? { x: face.chinX, y: face.chinY + CHEST_BELOW_CHIN * face.height } : { x: cx, y: box.y0 + CHEST_DOWN_BOX * boxH };
  const height = SPECTRE_HEIGHT * boxH;
  const hw = HOOD_WIDTH * height;
  const side = cx < frameW / 2 ? 1 : -1;
  const headX = face ? face.chinX : cx;
  const x = Math.min(frameW - HOOD_MARGIN_X * hw, Math.max(HOOD_MARGIN_X * hw, headX + side * (HOOD_ASIDE * boxW + hw)));
  const y = Math.max(HOOD_MARGIN_TOP * hw, face ? face.chinY - HOOD_ABOVE_CHIN * face.height : box.y0 + HOOD_DOWN_BOX * boxH);
  return { chest, hood: { x, y }, height, side };
}

// The soul on a curve from the chest (0) to the hood (1), bowed to the right of the way up.
export function soulPoint(chest: Point, hood: Point, soul: number): Point {
  const t = Math.min(1, Math.max(0, soul));
  if (t === 0) return chest;
  if (t === 1) return hood;
  const dx = hood.x - chest.x;
  const dy = hood.y - chest.y;
  const kx = chest.x + dx / 2 - dy * BOW;
  const ky = chest.y + dy / 2 + dx * BOW;
  const a = (1 - t) ** 2;
  const b = 2 * t * (1 - t);
  const c = t * t;
  return { x: a * chest.x + b * kx + c * hood.x, y: a * chest.y + b * ky + c * hood.y };
}
