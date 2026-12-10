import { readSettings, SETTINGS_KEY } from "../core/settings";
import { BACKGROUND_KEY, readBackground } from "../core/background";
import { BACKGROUND, CONNECT, ENGINE_GESTURES_KEY, ENGINE_PLATE_KEY, SETTINGS, type GestureWorkerReply, type PlateWorkerReply, type StatusWorkerMessage } from "./protocol";
import { isCallSite } from "../core/callSites";
import { ENGINE_REPLY_KEY, ENGINE_REQUEST_KEY, readRequest } from "./requestChannel";

// Extension-origin page inside a call site: hands the page's port to a worker that runs the engine, and
// relays the popup's plate and gesture commands to it (through chrome.storage, see requestChannel.ts).
const worker = new Worker("worker.js");
const pending = new Map<number, string>();
let nextId = 0;

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || !isCallSite(event.origin)) return;
  if (event.data?.type !== CONNECT || !event.ports[0]) return;
  worker.postMessage({ type: CONNECT }, [event.ports[0]]);
});

worker.onmessage = (event: MessageEvent<PlateWorkerReply | GestureWorkerReply | StatusWorkerMessage>) => {
  if (event.data.type === "status") {
    const { gestures, plate } = event.data;
    const update = { ...(gestures && { [ENGINE_GESTURES_KEY]: gestures }), ...(plate !== undefined && { [ENGINE_PLATE_KEY]: plate }) };
    chrome.storage.local.set(update).catch(() => {});
    return;
  }
  const requestId = pending.get(event.data.id);
  pending.delete(event.data.id);
  // Several call tabs may answer a capture: only the one with a live camera replies.
  if (requestId && event.data.reply) chrome.storage.local.set({ [ENGINE_REPLY_KEY]: { id: requestId, reply: event.data.reply } }).catch(() => {});
};

const onRequest = (raw: unknown) => {
  const request = readRequest(raw);
  if (!request) return;
  const id = nextId++;
  pending.set(id, request.id);
  worker.postMessage({ type: request.type, id, jutsu: request.jutsu, delayMs: request.delayMs });
};

const sendSettings = (raw: unknown) => worker.postMessage({ type: SETTINGS, settings: readSettings(raw) });
chrome.storage.local.get(SETTINGS_KEY).then((stored) => sendSettings(stored[SETTINGS_KEY]));
const sendBackground = (raw: unknown) => worker.postMessage({ type: BACKGROUND, dataUrl: readBackground(raw) });
chrome.storage.local.get(BACKGROUND_KEY).then((stored) => sendBackground(stored[BACKGROUND_KEY]));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes[SETTINGS_KEY]) sendSettings(changes[SETTINGS_KEY].newValue);
  if (changes[BACKGROUND_KEY]) sendBackground(changes[BACKGROUND_KEY].newValue);
  if (changes[ENGINE_REQUEST_KEY]) onRequest(changes[ENGINE_REQUEST_KEY].newValue);
});
