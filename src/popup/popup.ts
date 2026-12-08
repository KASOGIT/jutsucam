import { initialPanel, panelReducer, type PanelEvent, type PlateReply } from "../core/capturePanel";
import { readSettings, SETTINGS_KEY } from "../core/settings";
import { PLATE_CAPTURE, PLATE_STATUS, type PlateCommand } from "../engine/protocol";

const REPLY_TIMEOUT_MS = 2000;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const preview = $<HTMLImageElement>("preview");
const empty = $("empty");
const countdown = $("countdown");
const message = $("message");
const button = $<HTMLButtonElement>("capture");
const debug = $<HTMLInputElement>("debug");

let state = initialPanel;
let timer: ReturnType<typeof setInterval> | undefined;

// The engine iframe in a Meet tab answers; no Meet tab, or none with a live camera, means null.
function ask(type: PlateCommand): Promise<PlateReply | null> {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), REPLY_TIMEOUT_MS));
  const reply = chrome.runtime.sendMessage({ type }).then((r: PlateReply | undefined) => r ?? null, () => null);
  return Promise.race([reply, timeout]);
}

function dispatch(event: PanelEvent) {
  const before = state.phase;
  state = panelReducer(state, event);
  render();
  if (before === "idle" && state.phase === "counting") timer = setInterval(() => dispatch({ type: "tick" }), 1000);
  if (before === "counting" && state.phase === "capturing") {
    clearInterval(timer);
    ask(PLATE_CAPTURE).then((reply) => dispatch({ type: "captured", reply }));
  }
}

function render() {
  preview.hidden = !state.preview;
  if (state.preview) preview.src = state.preview;
  empty.hidden = Boolean(state.preview);
  // Live regions stay in the DOM and only change text, so screen readers announce them.
  countdown.textContent = state.phase === "idle" ? "" : state.phase === "counting" ? String(state.remaining) : "...";
  message.textContent = state.message?.text ?? "";
  if (state.message) message.dataset.kind = state.message.kind;
  const wasDisabled = button.disabled;
  button.disabled = state.phase !== "idle";
  if (wasDisabled && !button.disabled) button.focus();
  button.textContent = state.hasPlate ? "Recapture empty room" : "Capture empty room";
}

button.addEventListener("click", () => dispatch({ type: "start" }));
render();
ask(PLATE_STATUS).then((reply) => dispatch({ type: "status", reply }));

// The checkbox stays disabled until the stored value is shown, so a click cannot be overwritten by the read.
debug.disabled = true;
chrome.storage.local
  .get(SETTINGS_KEY)
  .then((stored) => (debug.checked = readSettings(stored[SETTINGS_KEY]).debugOverlay))
  .catch(() => (debug.checked = false))
  .finally(() => (debug.disabled = false));
debug.addEventListener("change", () => {
  chrome.storage.local.set({ [SETTINGS_KEY]: { debugOverlay: debug.checked } }).catch(() => (debug.checked = !debug.checked));
});
