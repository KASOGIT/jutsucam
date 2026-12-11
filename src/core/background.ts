import type { JutsuId } from "./settings";
import type { VanishState } from "./vanishStateMachine";

// The background picture: the popup stores it in chrome.storage.local as a JPEG data URL, the engine
// puts the person in front of it on every frame and uses it as the empty-room photo.
export const BACKGROUND_KEY = "background";
export const BACKGROUND_MAX_EDGE = 1920;
export const BACKGROUND_QUALITY = 0.85;
// About 2 MB of JPEG once base64 encoded: well inside the storage quota.
export const BACKGROUND_MAX_CHARS = 2_800_000;

export type Crop = { sx: number; sy: number; sw: number; sh: number };
// none: a jutsu keeps the room over the whole frame; raw: the camera as it came (segmenter failed);
// picture: the picture alone (models still loading); person: the person in front of the picture.
export type BackdropPlan = "none" | "raw" | "picture" | "person";

// The centred part of the picture with the camera's aspect, so it fills the frame without stretching.
export function coverCrop(srcW: number, srcH: number, dstW: number, dstH: number): Crop {
  if (srcW * dstH > dstW * srcH) {
    const sw = Math.round((srcH * dstW) / dstH);
    return { sx: Math.round((srcW - sw) / 2), sy: 0, sw, sh: srcH };
  }
  const sh = Math.round((srcW * dstH) / dstW);
  return { sx: 0, sy: Math.round((srcH - sh) / 2), sw: srcW, sh };
}

export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = maxEdge / Math.max(width, height);
  if (scale >= 1) return { width, height };
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// SVG is refused: it is a document, not pixels.
const IMAGE_DATA_URL = /^data:image\/(jpeg|png|webp);base64,/;

export function readBackground(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > BACKGROUND_MAX_CHARS || !IMAGE_DATA_URL.test(raw)) return null;
  return raw;
}

export function dataUrlBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function backdropPlan(state: VanishState, jutsu: JutsuId, models: { segmenter: boolean; settled: boolean }): BackdropPlan {
  // Gone until the recast, minutes perhaps: the segmenter can rest. The vortex's room covers the frame;
  // the dust cube's fades in over 800 ms and the reaper's ghost leaves the bare room, so the picture goes under them.
  if (state === "VANISHED" && jutsu === "vortexVanish") return "none";
  if (state === "VANISHED" && (jutsu === "dustCube" || jutsu === "reaperSeal")) return "picture";
  if (models.segmenter) return "person";
  return models.settled ? "raw" : "picture";
}
