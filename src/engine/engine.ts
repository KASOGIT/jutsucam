import { readSettings, SETTINGS_KEY } from "../core/settings";
import { CONNECT, MEET_ORIGIN, PLATE_CAPTURE, PLATE_STATUS, SETTINGS, type PlateWorkerReply } from "./protocol";

// Extension-origin page inside Meet: hands the page's port to a worker that runs the engine, and
// relays the popup's plate commands to it.
const worker = new Worker("worker.js");
const pending = new Map<number, (reply: unknown) => void>();
let nextId = 0;

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || event.origin !== MEET_ORIGIN) return;
  if (event.data?.type !== CONNECT || !event.ports[0]) return;
  worker.postMessage({ type: CONNECT }, [event.ports[0]]);
});

worker.onmessage = (event: MessageEvent<PlateWorkerReply>) => {
  const respond = pending.get(event.data.id);
  pending.delete(event.data.id);
  // Several Meet tabs may answer a capture: only the one with a live camera replies.
  if (respond && event.data.reply) respond(event.data.reply);
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || (msg?.type !== PLATE_STATUS && msg?.type !== PLATE_CAPTURE)) return;
  const id = nextId++;
  pending.set(id, sendResponse);
  worker.postMessage({ type: msg.type, id });
  return true;
});

const sendSettings = (raw: unknown) => worker.postMessage({ type: SETTINGS, settings: readSettings(raw) });
chrome.storage.local.get(SETTINGS_KEY).then((stored) => sendSettings(stored[SETTINGS_KEY]));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[SETTINGS_KEY]) sendSettings(changes[SETTINGS_KEY].newValue);
});
