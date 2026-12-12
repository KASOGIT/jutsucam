import type { Point } from "./blade";
import type { Box } from "./clones";
import type { VanishState } from "./vanishStateMachine";

// veil: how far the demon's veil is spread; hands: how far its hands reach; body: how much of the live person
// shows; soul: its place from the chest (0) to the demon's head (1); glow: how much of the soul shows.
export type ReaperStep = { mood: number; ghost: number; veil: number; flames: number; beads: number; hands: number; soul: number; glow: number; held: number; drain: number; body: number };
// The chin (landmark 152) and the face height, in the same units as the person box.
export type ReaperFace = { chinX: number; chinY: number; height: number };
// side: +1 when the spectre stands on the right of the person, -1 on the left.
// veil: where the hands bring the soul, inside the veil below the head.
export type ReaperAnchors = { chest: Point; hood: Point; veil: Point; height: number; side: number; top: number };

const GONE: ReaperStep = { mood: 0, ghost: 0, veil: 0, flames: 0, beads: 0, hands: 0, soul: 0, glow: 0, held: 0, drain: 0, body: 0 };
const OFF: ReaperStep = { ...GONE, body: 1 };
// CHARGING: the room goes cold, the ghost flames gather. VANISH: a giant demon rises behind the person with
// its veil open, its hands reach into the chest, pull the soul up in a stream as the person greys and fades,
// and it takes it; then the demon goes, leaving the empty room until the recast. REAPPEAR: the demon returns
// with its veil closed, opens it, the soul descends into the person's place and the person forms from it as
// the veil closes.
const CHARGE_MS = 1000;
const HALF_FLAMES = 0.5;
const GHOST_MS = 600;
const FLAMES_MS = 300;
const BEADS_AT = 200;
const BEADS_MS = 400;
const HANDS_AT = 500;
const HANDS_MS = 500;
const PULL_AT = 1000;
const PULL_MS = 900;
const GLOW_MS = 200;
const TAKEN_AT = 1900;
const TAKEN_MS = 300;
const SHUT_AT = 1700;
const SHUT_MS = 400;
const DRAIN_MS = 600;
const FADE_AT = 1200;
const FADE_MS = 1000;
const LET_GO_AT = 1700;
const LET_GO_MS = 300;
const LEAVE_AT = 2200;
const LEAVE_MS = 300;
// REAPPEAR.
const BACK_MS = 400;
const MOOD_BACK_MS = 300;
const VEIL_AT = 400;
const VEIL_MS = 400;
const VEIL_SHUT_AT = 1400;
const VEIL_SHUT_MS = 500;
const GLOW_BACK_AT = 400;
const FALL_AT = 600;
const FALL_MS = 600;
const FORM_AT = 1200;
const FORM_MS = 400;
const SOUL_OUT_MS = 400;
const COLOUR_AT = 1400;
const COLOUR_MS = 500;
const GHOST_OUT_AT = 1500;
const GHOST_OUT_MS = 500;
const END_AT = 1600;
const END_MS = 400;
// Anchors: the chest below the chin (or down the person box); the spectre beside the head, on the roomier
// side of the frame, at most 0.6 of the frame tall, its head raised above the person's (or at the box top)
// and kept inside the frame; its belly, where the soul goes, inside the veil below the head.
const CHEST_BELOW_CHIN = 1.2;
const CHEST_DOWN_BOX = 0.35;
const SPECTRE_HEIGHT = 1.4;
const SPECTRE_MAX = 0.6;
export const HOOD_WIDTH = 0.17;
const HOOD_ASIDE = 0.45;
const HOOD_ABOVE_CHIN = 1.6;
const HOOD_MARGIN_X = 1.4;
const HOOD_MARGIN_TOP = 1.0;
const VEIL_BELOW_HEAD = 2.2;
const VEIL_MARGIN_BOTTOM = 1.0;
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
          return { ...OFF, mood: ramp(e, CHARGE_MS), flames: HALF_FLAMES * ramp(e, CHARGE_MS) };
        case "VANISH": {
          const fade = 1 - ramp(e - LEAVE_AT, LEAVE_MS);
          const ghost = Math.min(ramp(e, GHOST_MS), fade);
          return {
            mood: fade,
            ghost,
            // The veil closes around the soul as it arrives, then holds it, lit through the cloth.
            veil: Math.min(ghost, 1 - ramp(e - SHUT_AT, SHUT_MS)),
            flames: Math.min(HALF_FLAMES + (1 - HALF_FLAMES) * ramp(e, FLAMES_MS), fade),
            beads: Math.min(ramp(e - BEADS_AT, BEADS_MS), fade),
            hands: e < PULL_AT ? ramp(e - HANDS_AT, HANDS_MS) : 1 - ramp(e - LET_GO_AT, LET_GO_MS),
            soul: ramp(e - PULL_AT, PULL_MS),
            glow: Math.min(ramp(e - PULL_AT, GLOW_MS), 1 - ramp(e - TAKEN_AT, TAKEN_MS)),
            held: Math.min(ramp(e - TAKEN_AT, TAKEN_MS), fade),
            drain: ramp(e - PULL_AT, DRAIN_MS),
            body: 1 - ramp(e - FADE_AT, FADE_MS),
          };
        }
        case "VANISHED":
          return GONE;
        case "REAPPEAR": {
          const back = 1 - ramp(e - END_AT, END_MS);
          const ghost = Math.min(ramp(e, BACK_MS), 1 - ramp(e - GHOST_OUT_AT, GHOST_OUT_MS));
          return {
            mood: Math.min(ramp(e, MOOD_BACK_MS), back),
            ghost,
            veil: Math.min(ramp(e - VEIL_AT, VEIL_MS), 1 - ramp(e - VEIL_SHUT_AT, VEIL_SHUT_MS)),
            flames: Math.min(ramp(e, MOOD_BACK_MS), back),
            beads: ghost,
            hands: 0,
            soul: 1 - ramp(e - FALL_AT, FALL_MS),
            glow: Math.min(ramp(e - GLOW_BACK_AT, GLOW_MS), 1 - ramp(e - FORM_AT, SOUL_OUT_MS)),
            held: Math.min(ghost, 1 - ramp(e - VEIL_AT, VEIL_MS)),
            drain: 1 - ramp(e - COLOUR_AT, COLOUR_MS),
            body: ramp(e - FORM_AT, FORM_MS),
          };
        }
      }
    },
  };
}

// Where the hands reach and the soul leaves (chest), the spectre's head (hood), its belly where the soul goes
// (veil) and how tall the spectre is.
// In pixels. A hood above the head would leave the frame in a normal webcam shot, so it stands beside it.
export function reaperAnchors(face: ReaperFace | null, box: Box | null, frameW: number, frameH: number): ReaperAnchors | null {
  if (!box) return null;
  const boxW = box.x1 - box.x0;
  const boxH = box.y1 - box.y0;
  const cx = (box.x0 + box.x1) / 2;
  const chest = face ? { x: face.chinX, y: face.chinY + CHEST_BELOW_CHIN * face.height } : { x: cx, y: box.y0 + CHEST_DOWN_BOX * boxH };
  const height = Math.min(SPECTRE_HEIGHT * boxH, SPECTRE_MAX * frameH);
  const hw = HOOD_WIDTH * height;
  const side = cx < frameW / 2 ? 1 : -1;
  const headX = face ? face.chinX : cx;
  const x = Math.min(frameW - HOOD_MARGIN_X * hw, Math.max(HOOD_MARGIN_X * hw, headX + side * (HOOD_ASIDE * boxW + hw)));
  const y = Math.max(HOOD_MARGIN_TOP * hw, face ? face.chinY - HOOD_ABOVE_CHIN * face.height : box.y0);
  const veil = { x, y: Math.min(frameH - VEIL_MARGIN_BOTTOM * hw, y + VEIL_BELOW_HEAD * hw) };
  return { chest, hood: { x, y }, veil, height, side, top: face ? face.chinY - face.height : box.y0 };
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

const rgb = (r: number, g: number, b: number) => [r / 255, g / 255, b / 255];
// The reaper's colours (0 to 1) and the vignette's depth at the corners.
export const REAPER = {
  night: rgb(150, 215, 215),
  lift: rgb(5, 15, 35),
  soul: rgb(40, 120, 255),
  stream: rgb(200, 235, 255),
  flame: rgb(230, 160, 210),
  vignette: 0.45,
  skin: rgb(59, 64, 77),
  dark: rgb(34, 37, 46),
  horn: rgb(74, 30, 30),
  hair: rgb(236, 240, 226),
  veil: rgb(240, 242, 246),
  fold: rgb(140, 148, 162),
  eye: rgb(191, 244, 255),
};

export type ReaperLights = { soul: { x: number; y: number; r: number; strength: number }; flames: { strength: number; reach: number } };

const SOUL_LIGHT_REACH = 3;
const SOUL_LIGHT = 0.6;
const FLAME_LIGHT = 0.35;
const FLAME_LIGHT_REACH = 0.25;

// The soul's light around it and the side flames' light along both frame edges, on the room and the person.
export function reaperLights(step: ReaperStep, anchors: ReaperAnchors, soul: Point, width: number): ReaperLights {
  return {
    soul: { x: soul.x, y: soul.y, r: SOUL_LIGHT_REACH * HOOD_WIDTH * anchors.height, strength: SOUL_LIGHT * step.glow },
    flames: { strength: FLAME_LIGHT * step.flames, reach: FLAME_LIGHT_REACH * width },
  };
}

const hash1 = (i: number) => {
  const v = Math.sin(i * 127.1) * 43758.5453;
  return (v - Math.floor(v)) * 2 - 1;
};

// Smooth 1D value noise in -1 to 1: a hash at each integer, smoothstep between them.
export function noise1(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const s = f * f * (3 - 2 * f);
  return hash1(i) + (hash1(i + 1) - hash1(i)) * s;
}

const WISP_POINTS = 13;
const WISP_SWING = 0.3;

// The soul's stream: n strands from where it left to where it is, each swinging off the straight way by
// moving noise, most in the middle, pinned at both ends.
export function wispStrands(from: Point, to: Point, hw: number, tMs: number, n: number): Point[][] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const nx = len > 0 ? -dy / len : 0;
  const ny = len > 0 ? dx / len : 0;
  const last = WISP_POINTS - 1;
  return Array.from({ length: n }, (_, s) =>
    Array.from({ length: WISP_POINTS }, (_, k) => {
      if (k === 0) return { ...from };
      if (k === last) return { ...to };
      const u = k / last;
      const off = WISP_SWING * hw * Math.sin(Math.PI * u) * noise1(7.3 * s + 3 * u - 0.0015 * tMs);
      return { x: from.x + dx * u + nx * off, y: from.y + dy * u + ny * off };
    }),
  );
}

// Two-bone IK: the elbow on the bend side (the sign of the cross product of shoulder to target with shoulder
// to elbow); a target out of reach or too near gets a straight arm toward it.
export function armJoints(shoulder: Point, target: Point, upper: number, fore: number, bend: number): { elbow: Point; wrist: Point } {
  const dx = target.x - shoulder.x;
  const dy = target.y - shoulder.y;
  const d = Math.hypot(dx, dy);
  // A target on the shoulder has no direction: hang the arm down.
  const ux = d > 1e-9 ? dx / d : 0;
  const uy = d > 1e-9 ? dy / d : 1;
  const along = (k: number) => ({ x: shoulder.x + ux * k, y: shoulder.y + uy * k });
  if (d >= upper + fore) return { elbow: along(upper), wrist: along(upper + fore) };
  if (d <= Math.abs(upper - fore)) return { elbow: along(upper), wrist: along(Math.abs(upper - fore)) };
  const a = (upper * upper - fore * fore + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, upper * upper - a * a));
  // (-uy, ux) is the side where the cross product is positive.
  const side = bend < 0 ? -1 : 1;
  return {
    elbow: { x: shoulder.x + ux * a - uy * h * side, y: shoulder.y + uy * a + ux * h * side },
    wrist: { x: target.x, y: target.y },
  };
}

// The hand closes over the last fifth of the reach and stays closed once the soul is out.
export function handGrip(reach: number, soul: number): number {
  if (soul > 0) return 1;
  return Math.min(1, Math.max(0, (reach - 0.8) / 0.2));
}

const quad = (a: Point, c: Point, b: Point, t: number): Point => ({
  x: (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * c.x + t * t * b.x,
  y: (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * c.y + t * t * b.y,
});
const cubic = (a: Point, c: Point, d: Point, b: Point, t: number): Point => {
  const s = 1 - t;
  return {
    x: s * s * s * a.x + 3 * s * s * t * c.x + 3 * s * t * t * d.x + t * t * t * b.x,
    y: s * s * s * a.y + 3 * s * s * t * c.y + 3 * s * t * t * d.y + t * t * t * b.y,
  };
};

// The oni's face in head widths about the head, clockwise from the brow top: 8 points down the cheek, 4 to
// the chin, then the left side mirrored. The shader bakes it.
export const ONI_FACE: Point[] = (() => {
  const right: Point[] = [];
  for (let k = 0; k <= 8; k++) right.push(cubic({ x: 0, y: -0.85 }, { x: 0.6, y: -0.85 }, { x: 0.62, y: 0.3 }, { x: 0.35, y: 0.85 }, k / 8));
  for (let k = 1; k <= 4; k++) right.push(quad({ x: 0.35, y: 0.85 }, { x: 0.15, y: 1.25 }, { x: 0, y: 1.3 }, k / 4));
  const left = right.slice(1, 12).reverse().map((p) => ({ x: -p.x, y: p.y }));
  return [...right, ...left];
})();

// The right horn: up from its base to the tip, back down the inner curve; the left one mirrors it.
export const ONI_HORN: Point[] = (() => {
  const points: Point[] = [];
  for (let k = 0; k <= 6; k++) points.push(quad({ x: 0.22, y: -0.7 }, { x: 0.37, y: -1.0 }, { x: 0.74, y: -1.1 }, k / 6));
  for (let k = 1; k <= 6; k++) points.push(quad({ x: 0.74, y: -1.1 }, { x: 0.47, y: -0.9 }, { x: 0.44, y: -0.68 }, k / 6));
  return points;
})();

// The corners the oni holds its veil by, in head widths about the head: out and up as the veil spreads.
// Shared with the oni shader, which bakes them.
export const VEIL_SHAPE = { out: 1.6, spread: 4.0, up: 3.2, rise: 2.2, sway: 0.15, neck: 1.5, sag: 0.8 };
export const HAIR_SHAPE = { rootX: 0.55, rootY: -0.35, rootUp: 0.75, length: 2.2, lengthMore: 2.6, sway: 0.25 };

// The veil's top edge in hw below the head, at |x| = ax: a cloak hung from the neck to each held corner
// (at `out`, `up`), sagging between them. The shader and the 2D `traceVeil` draw the same curve.
export function veilTopEdge(ax: number, out: number, up: number): number {
  const s = Math.min(1, Math.max(0, (ax - 0.8) / (out - 0.8)));
  const u = s * s * (3 - 2 * s);
  return VEIL_SHAPE.neck + (up - VEIL_SHAPE.neck) * u + VEIL_SHAPE.sag * Math.sin(Math.PI * u);
}

// Gold bead chain k slung across the cloak, in hw about the head: its ends just under the top edge at
// |x| = 0.9 + 0.7 k, scaled in together while the veil is too shut for the widest one (so they stay apart
// and inside the held corners), sagging 0.5 + 0.35 k at the middle.
export function beadChain(k: number, veil: number): { from: Point; to: Point; sag: number } {
  const out = VEIL_SHAPE.out + VEIL_SHAPE.spread * veil;
  const up = VEIL_SHAPE.up - VEIL_SHAPE.rise * veil;
  const a = (0.9 + 0.7 * k) * Math.min(1, (0.85 * out) / 2.3);
  const y = veilTopEdge(a, out, up) + 0.15;
  return { from: { x: -a, y }, to: { x: a, y }, sag: 0.5 + 0.35 * k };
}

// The arm holding a veil corner open: from the shoulder on that side, stretched so the elbow bends, raised.
export function cornerArm(head: Point, hw: number, corner: Point, side: number): { shoulder: Point; elbow: Point; wrist: Point } {
  const shoulder = { x: head.x + side * ARM_ROOTS[1].x * hw, y: head.y + ARM_ROOTS[1].y * hw };
  const bone = 0.55 * Math.hypot(corner.x - shoulder.x, corner.y - shoulder.y);
  // armJoints puts bend +1 on the (-uy, ux) side: below the line reaching right, so -side raises it.
  return { shoulder, ...armJoints(shoulder, corner, bone, bone, -side) };
}

export function veilCorners(veil: number, sway: number): [Point, Point] {
  const { out: o, spread, up: u, rise, sway: sw } = VEIL_SHAPE;
  const out = o + spread * veil;
  const up = u - rise * veil;
  return [{ x: -out, y: up + sway * sw }, { x: out, y: up - sway * sw }];
}

const wrap01 = (v: number) => ((v % 1) + 1) % 1;

// Hair strand i of n, in head widths about the head: rooted on the scalp, top strands fly out and up,
// side strands fall; the tip sways with time.
export function hairStrand(i: number, n: number, tMs: number): { root: Point; bend: Point; tip: Point } {
  const a = Math.PI * (0.02 + (0.96 * i) / (n - 1));
  const ox = -Math.cos(a);
  const oy = -Math.sin(a);
  const root = { x: ox * HAIR_SHAPE.rootX, y: HAIR_SHAPE.rootY + oy * HAIR_SHAPE.rootUp };
  const length = HAIR_SHAPE.length + HAIR_SHAPE.lengthMore * wrap01(i * 0.618);
  const lift = Math.sin(a) ** 3;
  return {
    root,
    bend: { x: root.x + ox * length * 0.45, y: root.y + oy * length * 0.3 * lift + length * (1 - lift) * 0.3 },
    tip: {
      x: root.x + ox * length * (0.35 + 0.4 * lift) + Math.sin(tMs * 0.0015 + i) * HAIR_SHAPE.sway,
      y: root.y + oy * length * 0.5 * lift + length * (1 - lift) * 0.95,
    },
  };
}

// The arms reach from inside the veil: the shoulders, then the veil sides; lite keeps the shoulders.
const ARM_ROOTS = [
  { x: -0.9, y: 1.6 },
  { x: 0.9, y: 1.6 },
  { x: -1.4, y: 2.5 },
  { x: 1.4, y: 2.5 },
];
export function armShoulders(hood: Point, hw: number, lite: boolean): Point[] {
  return ARM_ROOTS.slice(0, lite ? 2 : 4).map((r) => ({ x: hood.x + r.x * hw, y: hood.y + r.y * hw }));
}

// The soul cut-out (the person, held by its chest) shrinks on its way, to end whole in the belly: its head
// 0.9 hw above its chest, under the oni's chin.
const SOUL_START = 0.7;
const SOUL_END_HEAD = 0.9;
export function soulScale(soul: number, chestY: number, top: number, hw: number): number {
  const t = Math.min(1, Math.max(0, soul));
  // Bad landmarks can put the top at or below the chest: keep the starting size then.
  const end = chestY > top ? Math.min(SOUL_START, (SOUL_END_HEAD * hw) / (chestY - top)) : SOUL_START;
  return SOUL_START + (end - SOUL_START) * t;
}
