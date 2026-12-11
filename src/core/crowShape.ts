// Procedural crow shapes for the sprite atlas, in cell units: the cell spans -0.5 to 0.5, y down.
export type Point = { x: number; y: number };
export type WingPose = { reach: number; fold: number; sweep: number };
export type CrowOutline = { body: Point[]; wings: Point[][] };

export const ATLAS_COLUMNS = 4;
export const CROW_GUTTER = 0;

export function atlasCell(index: number, columns: number): { col: number; row: number } {
  return { col: 0, row: 0 };
}

export function wingPose(frame: number): WingPose {
  return { reach: 0, fold: 0, sweep: 0 };
}

export function crowOutline(pose: WingPose): CrowOutline {
  return { body: [], wings: [[], []] };
}

export function crowFrontOutline(frame: number): CrowOutline {
  return { body: [], wings: [[], []] };
}
