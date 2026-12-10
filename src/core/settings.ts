import type { Effect } from "./effectController";

export type EyesStyle = "mangekyo" | "sharingan" | "none";
export type CrowVanishSettings = { crows: boolean; genjutsu: boolean; eyes: EyesStyle };
export type JutsuId = "crowVanish" | "shadowClones" | "lightningBlade" | "substitution" | "fireball" | "hologram" | "dustCube" | "vortexVanish" | "reaperSeal";
export type LightningBladeSettings = { dim: boolean; faceLight: boolean; sparks: boolean };
export type ShadowClonesSettings = { chakra: boolean; charm: boolean };
export type SoundSettings = { enabled: boolean; volume: number; monitor: boolean };
// paused: jutsus off for a serious call, the camera goes out untouched until turned back on.
// usePicture: the stored background picture is used (else the captured room photo, and no backdrop).
export type Settings = { paused: boolean; usePicture: boolean; debugOverlay: boolean; consoleLogs: boolean; sound: SoundSettings; jutsus: { crowVanish: CrowVanishSettings; shadowClones: ShadowClonesSettings; lightningBlade: LightningBladeSettings } };

// chrome.storage.local key, shared by the popup (writes) and the engine (reads).
export const SETTINGS_KEY = "settings";

const EYES: EyesStyle[] = ["mangekyo", "sharingan", "none"];

export const DEFAULT_SETTINGS: Settings = {
  paused: false,
  usePicture: true,
  debugOverlay: false,
  consoleLogs: false,
  sound: { enabled: true, volume: 1, monitor: true },
  jutsus: { crowVanish: { crows: true, genjutsu: true, eyes: "mangekyo" }, shadowClones: { chakra: true, charm: false }, lightningBlade: { dim: true, faceLight: true, sparks: true } },
};

const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
const oneOf = <T>(v: unknown, values: readonly T[], fallback: T) => (values.includes(v as T) ? (v as T) : fallback);

export function readSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  const stored = obj(raw);
  const sound = obj(stored.sound);
  const crow = obj(obj(stored.jutsus).crowVanish);
  const blade = obj(obj(stored.jutsus).lightningBlade);
  const volume = typeof sound.volume === "number" && !Number.isNaN(sound.volume) ? Math.min(1, Math.max(0, sound.volume)) : d.sound.volume;
  return {
    paused: bool(stored.paused, d.paused),
    usePicture: bool(stored.usePicture, d.usePicture),
    debugOverlay: bool(stored.debugOverlay, d.debugOverlay),
    consoleLogs: bool(stored.consoleLogs, d.consoleLogs),
    sound: { enabled: bool(sound.enabled, d.sound.enabled), volume, monitor: bool(sound.monitor, d.sound.monitor) },
    jutsus: {
      crowVanish: {
        crows: bool(crow.crows, d.jutsus.crowVanish.crows),
        genjutsu: bool(crow.genjutsu, d.jutsus.crowVanish.genjutsu),
        eyes: oneOf(crow.eyes, EYES, d.jutsus.crowVanish.eyes),
      },
      shadowClones: { chakra: bool(obj(obj(stored.jutsus).shadowClones).chakra, d.jutsus.shadowClones.chakra), charm: bool(obj(obj(stored.jutsus).shadowClones).charm, d.jutsus.shadowClones.charm) },
      lightningBlade: {
        dim: bool(blade.dim, d.jutsus.lightningBlade.dim),
        faceLight: bool(blade.faceLight, d.jutsus.lightningBlade.faceLight),
        sparks: bool(blade.sparks, d.jutsus.lightningBlade.sparks),
      },
    },
  };
}

export function applyJutsu(effect: Effect, cfg: CrowVanishSettings): Effect {
  const out = { ...effect };
  if (!cfg.genjutsu) {
    out.atmosphere = 0;
    out.lightning = null;
  }
  if (cfg.eyes !== "mangekyo") {
    out.morph = 0;
    out.flare = 0;
  }
  if (cfg.eyes === "none") out.glow = 0;
  return out;
}

// Toolbar badge text, so a pause shows without opening the popup.
export function pauseBadge(settings: Settings): string {
  return settings.paused ? "OFF" : "";
}

export function cueVolume(sound: SoundSettings): number | null {
  return sound.enabled && sound.volume > 0 ? sound.volume : null;
}
