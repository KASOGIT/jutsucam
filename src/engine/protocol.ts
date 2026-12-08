export const ENGINE_IFRAME_ID = "vanishcam-engine";
export const CONNECT = "vanishcam-connect";
export const MEET_ORIGIN = "https://meet.google.com";

import type { Recording } from "../core/recorder";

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
  | { type: "log"; message: string }
  | { type: "error"; message: string }
  | { type: "record"; ms: number }
  | { type: "recording"; recording: Recording };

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
