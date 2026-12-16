import { GESTURE_ADD_STEP, GESTURE_DELETE, GESTURE_RECORD, GESTURE_STATUS, PLATE_CAPTURE, PLATE_STATUS, type GestureCommand, type PlateCommand } from "./protocol";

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
const COMMANDS: readonly string[] = [PLATE_STATUS, PLATE_CAPTURE, GESTURE_STATUS, GESTURE_RECORD, GESTURE_ADD_STEP, GESTURE_DELETE];

export function readRequest(raw: unknown): EngineRequest | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { id, type, jutsu, delayMs } = raw as Record<string, unknown>;
  if (typeof id !== "string" || id === "" || typeof type !== "string" || !COMMANDS.includes(type)) return null;
  if (jutsu !== undefined && typeof jutsu !== "string") return null;
  if (delayMs !== undefined && !(typeof delayMs === "number" && delayMs >= 0)) return null;
  return { id, type: type as EngineCommand, ...(jutsu !== undefined && { jutsu }), ...(delayMs !== undefined && { delayMs }) };
}

// The reply stored for request `id`, or null when the stored value answers another request or none.
export function replyFor(raw: unknown, id: string): unknown {
  if (typeof raw !== "object" || raw === null) return null;
  const stored = raw as Partial<EngineReply>;
  return stored.id === id ? (stored.reply ?? null) : null;
}

// Sends a request and resolves with the first reply to it, or null after timeoutMs.
export function requestEngine(storage: typeof chrome.storage, request: Omit<EngineRequest, "id">, timeoutMs: number): Promise<unknown> {
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const done = (reply: unknown) => {
      clearTimeout(timer);
      storage.onChanged.removeListener(onChanged);
      resolve(reply);
    };
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local" || !changes[ENGINE_REPLY_KEY]) return;
      const reply = replyFor(changes[ENGINE_REPLY_KEY].newValue, id);
      if (reply !== null) done(reply);
    };
    const timer = setTimeout(() => done(null), timeoutMs);
    storage.onChanged.addListener(onChanged);
    storage.local.set({ [ENGINE_REQUEST_KEY]: { id, ...request } }).catch(() => done(null));
  });
}
