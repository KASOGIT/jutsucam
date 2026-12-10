import type { Point } from "./blade";
import type { Box } from "./clones";
import type { VanishState } from "./vanishStateMachine";

export type ReaperStep = { mood: number; spectre: number; eyes: number; arm: number; soul: number; swallow: number; drain: number; outline: number };
export type ReaperFace = { chinX: number; chinY: number; height: number };
export type ReaperAnchors = { chest: Point; hood: Point; height: number };

const OFF: ReaperStep = { mood: 0, spectre: 0, eyes: 0, arm: 0, soul: 0, swallow: 0, drain: 0, outline: 0 };

export function createReaperController() {
  return {
    update(_next: VanishState, _tMs: number): ReaperStep {
      return OFF;
    },
  };
}

export function reaperAnchors(_face: ReaperFace | null, _box: Box | null): ReaperAnchors | null {
  return null;
}

export function soulPoint(chest: Point, _hood: Point, _soul: number): Point {
  return chest;
}
