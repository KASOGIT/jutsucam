import type { Anchor, Point } from "./blade";
import { type VanishState } from "./vanishStateMachine";

export type Corner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";
export type DustCubeStep = { hands: boolean; segmenter: boolean; cube: number; aim: boolean; extend: number; flash: number; dust: number; void: number };
export type Mote = { x: number; y: number; at: number; vx: number; vy: number };
export type MoteFrame = { x: number; y: number; alpha: number };

export const CUBE_EDGES: [number, number][] = [];

export function createDustCubeController() {
  return {
    update(_state: VanishState, _tMs: number): DustCubeStep {
      return { hands: false, segmenter: false, cube: 0, aim: false, extend: 0, flash: 0, dust: 0, void: 0 };
    },
  };
}

export function pointDirection(_hands: Point[][], _width: number, _height: number): Point | null {
  return { x: NaN, y: NaN };
}

export function cornerPoint(_corner: Corner, _width: number, _height: number): Point {
  return { x: NaN, y: NaN };
}

export function aimCorner(_from: Point, _dir: Point | null, _width: number, _height: number, _last: Corner | null): Corner | null {
  return null;
}

export function prismVertices(_anchor: Anchor, _corner: Point, _u: number, _roll: number): Point[] {
  return [];
}

export function convexHull(_points: Point[]): Point[] {
  return [];
}

export function pathMask(_hull: Point[], width: number, height: number, _out?: Float32Array): Float32Array {
  return new Float32Array(width * height).fill(NaN);
}

export function dustTimes(_path: Float32Array, width: number, height: number, _from: Point, _to: Point, _noise: number, _out?: Float32Array): Float32Array {
  return new Float32Array(width * height).fill(NaN);
}

export function dustAlpha(times: Float32Array, _s: number, _out?: Uint8ClampedArray): Uint8ClampedArray {
  return new Uint8ClampedArray(times.length).fill(7);
}

export function spawnMotes(_times: Float32Array, _width: number, _height: number, _count: number, _rand: () => number): Mote[] {
  return [];
}

export function moteFrame(_mote: Mote, _ageMs: number): MoteFrame | null {
  return { x: NaN, y: NaN, alpha: NaN };
}
