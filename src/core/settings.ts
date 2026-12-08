import type { Effect } from "./effectController";

export type EyesStyle = "mangekyo" | "sharingan" | "none";
export type CrowVanishSettings = { crows: boolean; genjutsu: boolean; eyes: EyesStyle };
export type JutsuId = "crowVanish";
export type SoundSettings = { enabled: boolean; volume: number };
export type Settings = { debugOverlay: boolean; sound: SoundSettings; jutsu: JutsuId; jutsus: { crowVanish: CrowVanishSettings } };

// chrome.storage.local key, shared by the popup (writes) and the engine (reads).
export const SETTINGS_KEY = "settings";

export const JUTSUS: { id: JutsuId; label: string }[] = [];

export const DEFAULT_SETTINGS = {} as Settings;

export function readSettings(_raw: unknown): Settings {
  return { debugOverlay: false } as Settings;
}

export function applyJutsu(effect: Effect, _cfg: CrowVanishSettings): Effect {
  return effect;
}

export function cueVolume(_sound: SoundSettings): number | null {
  return 0;
}
