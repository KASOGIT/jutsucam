import type { Rect } from "./clones";

export type CloudBand = { x: number; y: number; width: number; puffR: number };
export type Heart = { x: number; y: number; size: number; born: number };

export const HEART_MS = 0;
export const CHARM_PINK = { r: 0, g: 0, b: 0 };

export const cloudBands = (_rect: Rect, _tMs: number): CloudBand[] => [0, 1, 2].map(() => ({ x: 0, y: 0, width: 0, puffR: 0 }));
export const spawnHeart = (rect: Rect, born: number, _rand: () => number): Heart => ({ x: rect.cx, y: rect.cy, size: 0, born });
export const heartFrame = (_heart: Heart, _tMs: number): { x: number; y: number; size: number; alpha: number } | null => null;
