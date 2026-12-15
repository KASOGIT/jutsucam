import type { RecordedJutsu } from "./gesture";

// Keyboard moves between the popup tabs (the ARIA tabs pattern): arrows wrap, Home and End jump.
export function nextTab(index: number, key: string, count: number): number | null {
  switch (key) {
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

// The line under a jutsu's name: how it is started, and for the jutsus that show the empty room whether its photo is missing.
// Empty until the engine answers (null).
export function jutsuStatus(jutsu: RecordedJutsu, recorded: Partial<Record<RecordedJutsu, GestureStatus>> | null, hasPlate: boolean): string {
  if (!recorded) return "";
  const info = recorded[jutsu];
  const steps = info?.steps && info.steps > 1 ? `, ${info.steps} steps` : "";
  const trigger = info ? `recorded, ${info.hands} hand${info.hands > 1 ? "s" : ""}${steps}` : jutsu === "crowVanish" ? "Tiger seal" : "not recorded";
  const needsPlate = jutsu === "crowVanish" || jutsu === "substitution" || jutsu === "dustCube" || jutsu === "vortexVanish" || jutsu === "reaperSeal";
  return needsPlate && !hasPlate ? `${trigger}, needs room photo` : trigger;
}

// steps: only for a combination (2 or 3 steps).
export type GestureStatus = { hands: number; steps?: number };
export type EngineStatus = { gestures: Partial<Record<RecordedJutsu, GestureStatus>> | null; plate: boolean | null };

const JUTSUS: RecordedJutsu[] = ["crowVanish", "shadowClones", "lightningBlade", "substitution", "fireball", "hologram", "dustCube", "vortexVanish", "reaperSeal"];

// What the engine last stored in chrome.storage.local, so the popup shows it with no Meet tab open.
// Each part is null when nothing usable is stored for it.
export function readEngineStatus(gestures: unknown, plate: unknown): EngineStatus {
  let out: EngineStatus["gestures"] = null;
  if (typeof gestures === "object" && gestures !== null) {
    out = {};
    for (const jutsu of JUTSUS) {
      const { hands, steps } = (gestures as Record<string, { hands?: unknown; steps?: unknown } | undefined>)[jutsu] ?? {};
      if (hands === 1 || hands === 2) out[jutsu] = steps === 2 || steps === 3 ? { hands, steps } : { hands };
    }
  }
  return { gestures: out, plate: typeof plate === "boolean" ? plate : null };
}
