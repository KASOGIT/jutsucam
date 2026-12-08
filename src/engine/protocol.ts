export const ENGINE_IFRAME_ID = "vanishcam-engine";
export const CONNECT = "vanishcam-connect";
export const MEET_ORIGIN = "https://meet.google.com";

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
  | { type: "log"; message: string };

export async function packFrame(
  frame: VideoFrame,
  mode: TransportMode,
  t: number,
): Promise<[FrameMessage, Transferable[]]> {
  if (mode === "frame") return [{ type: "frame", t, frame }, [frame]];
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
  frame.close();
  return [{ type: "frame", t, buffer, init }, [buffer]];
}

export function unpackFrame(msg: FrameMessage): VideoFrame {
  return "frame" in msg ? msg.frame : new VideoFrame(msg.buffer, msg.init);
}
