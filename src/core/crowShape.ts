// Procedural crow shapes for the sprite atlas, in cell units: the cell spans -0.5 to 0.5, y down.
// Top view faces right (+x) with the wings along y; front view faces the camera, head up.
export type Point = { x: number; y: number };
// reach: projected half-span as a share of the full one; fold: how far the hand is tucked back (0 to 1);
// sweep: wingtip shift along the body, + forward.
export type WingPose = { reach: number; fold: number; sweep: number };
export type CrowOutline = { body: Point[]; wings: Point[][] };

// 5 x 5 cells of 256 px: crow top 0 to 7, front 8 to 11, feathers 12 and 13, smoke 14, back 15 to 18.
export const ATLAS_COLUMNS = 5;
export const CROW_GUTTER = 16 / 256;
const HALF = 0.5 - CROW_GUTTER;
// A real crow spans about twice its length: half-span HALF, body length HALF.
const BODY = HALF / 2;
const FINGERS = 5;

// Downstroke on frames 0 to 3 (wings spread), upstroke on 4 to 6 (hand tucked back), frame 7 opening again.
const POSES: WingPose[] = [
  { reach: 1, fold: 0, sweep: 0.1 },
  { reach: 0.92, fold: 0, sweep: 0.05 },
  { reach: 0.8, fold: 0.1, sweep: 0 },
  { reach: 0.68, fold: 0.3, sweep: -0.05 },
  { reach: 0.55, fold: 0.6, sweep: -0.1 },
  { reach: 0.48, fold: 0.8, sweep: -0.1 },
  { reach: 0.62, fold: 0.5, sweep: -0.05 },
  { reach: 0.85, fold: 0.15, sweep: 0.05 },
];

export function atlasCell(index: number, columns: number): { col: number; row: number } {
  return { col: index % columns, row: Math.floor(index / columns) };
}

export function wingPose(frame: number): WingPose {
  return POSES[frame % POSES.length];
}

const mirrorY = (pts: Point[]) => pts.map((p) => ({ x: p.x, y: p.y === 0 ? 0 : -p.y }));
const mirrorX = (pts: Point[]) => pts.map((p) => ({ x: p.x === 0 ? 0 : -p.x, y: p.y }));

// One wing on the -y side, from the shoulder out: a leading edge bowed forward to the wrist, five
// primaries splayed like fingers at the tip (the first reaches the full half-span), then the trailing
// edge back along the secondaries. Folding tucks the hand back and closes the fingers.
function topWing({ reach, fold, sweep }: WingPose): Point[] {
  const span = HALF * reach;
  const wristX = BODY * (0.45 + sweep - 0.5 * fold);
  const pts: Point[] = [{ x: BODY * 0.25, y: 0 }, { x: BODY * (0.4 + sweep * 0.5), y: -span * 0.3 }, { x: wristX, y: -span * 0.6 }];
  const spread = 0.16 * (1 - 0.5 * fold);
  for (let i = 0; i < FINGERS; i++) {
    const tip = { x: wristX - BODY * (0.05 + spread * i + 0.6 * fold * (i / FINGERS)), y: -span * (1 - 0.035 * i) };
    pts.push(tip);
    if (i < FINGERS - 1) pts.push({ x: tip.x - BODY * spread * 0.5, y: -span * 0.78 });
  }
  pts.push({ x: -BODY * (0.35 + 0.2 * fold), y: -span * 0.62 }, { x: -BODY * 0.3, y: -span * 0.3 }, { x: -BODY * 0.4, y: 0 });
  return pts;
}

// Body seen from above: beak at +BODY, head, chest, then a fanned tail ending at -BODY.
const TOP_BODY: Point[] = [
  { x: BODY, y: 0 },
  { x: BODY * 0.75, y: -BODY * 0.07 },
  { x: BODY * 0.55, y: -BODY * 0.16 },
  { x: BODY * 0.2, y: -BODY * 0.2 },
  { x: -BODY * 0.45, y: -BODY * 0.13 },
  { x: -BODY, y: -BODY * 0.3 },
  { x: -BODY * 0.92, y: 0 },
  { x: -BODY, y: BODY * 0.3 },
  { x: -BODY * 0.45, y: BODY * 0.13 },
  { x: BODY * 0.2, y: BODY * 0.2 },
  { x: BODY * 0.55, y: BODY * 0.16 },
  { x: BODY * 0.75, y: BODY * 0.07 },
];

export function crowOutline(pose: WingPose): CrowOutline {
  const wing = topWing(pose);
  return { body: TOP_BODY, wings: [wing, mirrorY(wing)] };
}

// Front view, 4 frames: wings up, level, down, level. Tip height as a share of the half-span.
const FRONT_LIFT = [-0.55, 0, 0.45, 0.05];
const FRONT_REACH = [0.85, 1, 0.9, 0.95];

const FRONT_BODY: Point[] = [
  { x: 0, y: -BODY * 0.95 },
  { x: BODY * 0.2, y: -BODY * 0.8 },
  { x: BODY * 0.28, y: -BODY * 0.3 },
  { x: BODY * 0.24, y: BODY * 0.4 },
  { x: BODY * 0.3, y: BODY },
  { x: 0, y: BODY * 0.85 },
  { x: -BODY * 0.3, y: BODY },
  { x: -BODY * 0.24, y: BODY * 0.4 },
  { x: -BODY * 0.28, y: -BODY * 0.3 },
  { x: -BODY * 0.2, y: -BODY * 0.8 },
];

export function crowFrontOutline(frame: number): CrowOutline {
  const f = frame % FRONT_LIFT.length;
  const span = HALF * FRONT_REACH[f];
  const lift = FRONT_LIFT[f] * span;
  // Left wing (-x): shoulder, wrist, five primaries, trailing edge.
  const wing: Point[] = [{ x: -BODY * 0.2, y: -BODY * 0.35 }, { x: -span * 0.5, y: lift * 0.5 - BODY * 0.12 }];
  for (let i = 0; i < FINGERS; i++) {
    const tip = { x: -span * (1 - 0.06 * i), y: lift + BODY * 0.08 * i };
    wing.push(tip, { x: tip.x + span * 0.08, y: tip.y + BODY * 0.06 });
  }
  wing.push({ x: -span * 0.45, y: lift * 0.45 + BODY * 0.2 }, { x: -BODY * 0.2, y: BODY * 0.15 });
  return { body: FRONT_BODY, wings: [wing, mirrorX(wing)] };
}

// Back view: the body seen from behind, head up with no beak, and the tail fanned out below it.
const BACK_BODY: Point[] = [
  { x: 0, y: -BODY * 0.9 },
  { x: BODY * 0.2, y: -BODY * 0.75 },
  { x: BODY * 0.28, y: -BODY * 0.3 },
  { x: BODY * 0.22, y: BODY * 0.5 },
  { x: BODY * 0.45, y: BODY * 1.6 },
  { x: BODY * 0.15, y: BODY * 1.45 },
  { x: 0, y: BODY * 1.65 },
  { x: -BODY * 0.15, y: BODY * 1.45 },
  { x: -BODY * 0.45, y: BODY * 1.6 },
  { x: -BODY * 0.22, y: BODY * 0.5 },
  { x: -BODY * 0.28, y: -BODY * 0.3 },
  { x: -BODY * 0.2, y: -BODY * 0.75 },
];

export function crowBackOutline(frame: number): CrowOutline {
  return { body: BACK_BODY, wings: crowFrontOutline(frame).wings };
}
