import type { SoundCue } from "../core/crowSound";
import type { PlateReply } from "../core/capturePanel";
import type { RecordedJutsu } from "../core/gesture";
export const ENGINE_IFRAME_ID = "jutsucam-engine";
export const CONNECT = "jutsucam-connect";


// "frame": VideoFrame transferred as is. "buffer": pixels copied into an ArrayBuffer, for when the
// page and the extension frame are in different agent clusters and VideoFrame cannot cross.
export type TransportMode = "frame" | "buffer";

export type FrameMessage =
  | { type: "frame"; t: number; frame: VideoFrame }
  | { type: "frame"; t: number; buffer: ArrayBuffer; init: VideoFrameBufferInit };

export type EngineMessage =
  | FrameMessage
  | { type: "probe"; frame?: VideoFrame; ok?: boolean }
  | { type: "mode"; mode: TransportMode }
  | { type: "log"; message: string; level?: "error" }
  | { type: "logs"; on: boolean }
  | { type: "cue"; cue: SoundCue; volume: number; monitor: boolean }
  | { type: "sound"; cue: SoundCue; bytes: ArrayBuffer }
  | { type: "error"; message: string };

export async function packFrame(
  frame: VideoFrame,
  mode: TransportMode,
  t: number,
): Promise<[FrameMessage, Transferable[]]> {
  if (mode === "frame") return [{ type: "frame", t, frame }, [frame]];
  try {
    const rect = frame.visibleRect!;
    const buffer = new ArrayBuffer(frame.allocationSize());
    const layout = await frame.copyTo(buffer);
    const init: VideoFrameBufferInit = {
      format: frame.format!,
      codedWidth: rect.width,
      codedHeight: rect.height,
      timestamp: frame.timestamp,
      layout,
    };
    return [{ type: "frame", t, buffer, init }, [buffer]];
  } finally {
    frame.close();
  }
}

export function unpackFrame(msg: FrameMessage): VideoFrame {
  return "frame" in msg ? msg.frame : new VideoFrame(msg.buffer, msg.init);
}

export type SignerRequest = { id: number; pixels: ArrayBuffer };
export type SignerReply =
  | { type: "ready" }
  | { type: "failed"; message: string }
  | { type: "sign"; id: number; sample: { classId: number; score: number }; ms: number }
  | { type: "error"; id: number; message: string };

// Popup -> engine page (chrome.runtime) -> worker. A capture reply of null means this engine has no live camera.
export const PLATE_STATUS = "jutsucam-plate-status";
export const PLATE_CAPTURE = "jutsucam-plate-capture";
export type PlateCommand = typeof PLATE_STATUS | typeof PLATE_CAPTURE;
// engine -> worker: the stored settings, sent at load and on every change.
export const SETTINGS = "jutsucam-settings";
// engine -> worker: the background picture (a data URL, null once removed), sent at load and on every change.
export const BACKGROUND = "jutsucam-background";
export type PlateRequest = { type: PlateCommand; id: number };
export type PlateWorkerReply = { type: "plate"; id: number; reply: PlateReply | null };
// The engine's recordings and photo live in its own storage, which the popup cannot reach: the worker
// sends each part when it changes and engine.ts mirrors it into chrome.storage.local. Separate keys, so a
// tab whose photo is stale cannot overwrite it when it only reports its gestures, and the reverse.
export const ENGINE_GESTURES_KEY = "engineGestures";
export const ENGINE_PLATE_KEY = "enginePlate";

// Recorded gestures: the popup asks for their status, records one from the live camera (the first step of
// a combination, or a step added at its end) or deletes one.
export const GESTURE_STATUS = "jutsucam-gesture-status";
export const GESTURE_RECORD = "jutsucam-gesture-record";
export const GESTURE_ADD_STEP = "jutsucam-gesture-add-step";
export const GESTURE_DELETE = "jutsucam-gesture-delete";
export type GestureCommand = typeof GESTURE_STATUS | typeof GESTURE_RECORD | typeof GESTURE_ADD_STEP | typeof GESTURE_DELETE;
// hands: the first step's hand count.
export type GestureInfo = { samples: number; hands: number; steps: number };
export type GestureReply = { recorded: Partial<Record<RecordedJutsu, GestureInfo>>; error?: string };
// delayMs: the popup countdown; the worker ignores the seal and gestures from the request on, so the pose
// taken during the countdown fires nothing.
export type GestureRequest = { type: GestureCommand; id: number; jutsu?: RecordedJutsu; delayMs?: number };
export type GestureWorkerReply = { type: "gesture"; id: number; reply: GestureReply | null };
export type StatusWorkerMessage = { type: "status"; gestures?: GestureReply["recorded"]; plate?: boolean };
