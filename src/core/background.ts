import type { JutsuId } from "./settings";
import type { VanishState } from "./vanishStateMachine";

export const BACKGROUND_KEY = "background";
export const BACKGROUND_MAX_EDGE = 1920;
export const BACKGROUND_QUALITY = 0.85;
export const BACKGROUND_MAX_CHARS = 2_800_000;

export type Crop = { sx: number; sy: number; sw: number; sh: number };
export type BackdropPlan = "none" | "raw" | "picture" | "person";

export function coverCrop(srcW: number, srcH: number, dstW: number, dstH: number): Crop {
  return { sx: 0, sy: 0, sw: srcW, sh: srcH };
}

export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  return { width, height };
}

export function readBackground(raw: unknown): string | null {
  return null;
}

export function dataUrlBytes(dataUrl: string): Uint8Array {
  return new Uint8Array();
}

export function backdropPlan(state: VanishState, jutsu: JutsuId, models: { segmenter: boolean; settled: boolean }): BackdropPlan {
  return "person";
}
