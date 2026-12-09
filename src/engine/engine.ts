import { readSettings, SETTINGS_KEY } from "../core/settings";
import { CONNECT, ENGINE_GESTURES_KEY, ENGINE_PLATE_KEY, GESTURE_RECORD, GESTURE_STATUS, PLATE_CAPTURE, PLATE_STATUS, SETTINGS, type GestureWorkerReply, type PlateWorkerReply, type StatusWorkerMessage } from "./protocol";
import { isCallSite } from "../core/callSites";

// Extension-origin page inside a call site: hands the page's port to a worker that runs the engine, and
// relays the popup's plate and gesture commands to it.
const worker = new Worker("worker.js");
const pending = new Map<number, (reply: unknown) => void>();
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
  const respond = pending.get(event.data.id);
  pending.delete(event.data.id);
  // Several Meet tabs may answer a capture: only the one with a live camera replies.
  if (respond && event.data.reply) respond(event.data.reply);
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || ![PLATE_STATUS, PLATE_CAPTURE, GESTURE_STATUS, GESTURE_RECORD].includes(msg?.type)) return;
  const id = nextId++;
  pending.set(id, sendResponse);
  worker.postMessage({ type: msg.type, id, jutsu: msg.jutsu, delayMs: msg.delayMs });
  return true;
});

const sendSettings = (raw: unknown) => worker.postMessage({ type: SETTINGS, settings: readSettings(raw) });
chrome.storage.local.get(SETTINGS_KEY).then((stored) => sendSettings(stored[SETTINGS_KEY]));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[SETTINGS_KEY]) sendSettings(changes[SETTINGS_KEY].newValue);
});
