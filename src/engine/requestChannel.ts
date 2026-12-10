import { GESTURE_RECORD, GESTURE_STATUS, PLATE_CAPTURE, PLATE_STATUS, type GestureCommand, type PlateCommand } from "./protocol";

// The popup reaches the engine frames through chrome.storage: Firefox does not deliver runtime
// messages to an extension frame inside a web page, but it does deliver storage changes. The popup
// writes a request under ENGINE_REQUEST_KEY; an engine frame that can answer writes its reply,
// tagged with the request id, under ENGINE_REPLY_KEY.
export const ENGINE_REQUEST_KEY = "engineRequest";
export const ENGINE_REPLY_KEY = "engineReply";

export type EngineCommand = PlateCommand | GestureCommand;
export type EngineRequest = { id: string; type: EngineCommand; jutsu?: string; delayMs?: number };
export type EngineReply = { id: string; reply: unknown };

// A stored value read back as a request, or null when it is not a well-formed one.
export function readRequest(raw: unknown): EngineRequest | null {
  return null;
}

// The reply stored for request `id`, or null when the stored value answers another request or none.
export function replyFor(raw: unknown, id: string): unknown {
  return undefined;
}
