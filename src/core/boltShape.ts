import type { Anchor, Point } from "./blade";

export const BOLT_FLOATS = 6;
export const BOLT_SLOTS = 5;
export const BOLT_LIFE_MS = 200;

export type Bolt = { points: Point[]; widths: number[] };
export type BoltSet = { main: Bolt; branches: Bolt[] };

export function boltSlot(slot: number, tMs: number, base: number): { seed: number; age: number } {
  return { seed: 0, age: 0 };
}

export function boltLife(age: number): { reach: number; alpha: number } {
  return { reach: 0, alpha: 0 };
}

export function bladeBolt(anchor: Anchor, dir: Point, power: number, seed: number): BoltSet {
  return { main: { points: [], widths: [] }, branches: [] };
}

export function forward(face: Point | null, anchor: Point): Point {
  return { x: 0, y: 0 };
}

export function faceLight(anchor: Anchor, face: Anchor, power: number): { x: number; y: number; radius: number; intensity: number } {
  return { x: 0, y: 0, radius: 0, intensity: 0 };
}
