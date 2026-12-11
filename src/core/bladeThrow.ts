import type { Anchor, Point, Spark } from "./blade";

export function pointingDir(hand: Point[], width: number, height: number): Point | null {
  return null;
}

export function createThrowCharge() {
  return {
    update(dir: Point | null, tMs: number): { charge: number; fired: Point | null } {
      return { charge: 0, fired: null };
    },
    reset() {},
  };
}

export function throwSparks(anchor: Anchor, dir: Point, count: number, rand: () => number): Spark[] {
  return [];
}
