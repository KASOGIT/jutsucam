import { initialPanel, panelReducer, type PanelEvent, type PlateReply } from "../core/capturePanel";
import { DEFAULT_SETTINGS, JUTSUS, readSettings, SETTINGS_KEY, type EyesStyle, type JutsuId, type Settings } from "../core/settings";
import { GESTURE_RECORD, GESTURE_STATUS, PLATE_CAPTURE, PLATE_STATUS, type GestureReply, type PlateCommand } from "../engine/protocol";
import type { RecordedJutsu } from "../core/gesture";

const REPLY_TIMEOUT_MS = 2000;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const preview = $<HTMLImageElement>("preview");
const empty = $("empty");
const countdown = $("countdown");
const message = $("message");
const button = $<HTMLButtonElement>("capture");
const debug = $<HTMLInputElement>("debug");
const jutsu = $<HTMLSelectElement>("jutsu");
const eyes = $<HTMLSelectElement>("eyes");
const crows = $<HTMLInputElement>("crows");
const genjutsu = $<HTMLInputElement>("genjutsu");
const chakra = $<HTMLInputElement>("chakra");
const monitor = $<HTMLInputElement>("monitor");
const bladeDim = $<HTMLInputElement>("blade-dim");
const bladeLight = $<HTMLInputElement>("blade-light");
const bladeSparks = $<HTMLInputElement>("blade-sparks");
const sound = $<HTMLInputElement>("sound");
const volume = $<HTMLInputElement>("volume");
const volumeValue = $<HTMLOutputElement>("volume-value");
const settingsError = $("settings-error");
const controls = [debug, jutsu, eyes, crows, genjutsu, chakra, bladeDim, bladeLight, bladeSparks, sound, monitor, volume];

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

for (const { id, label } of JUTSUS) jutsu.add(new Option(label, id));

let settings: Settings = DEFAULT_SETTINGS;

function showSettings() {
  debug.checked = settings.debugOverlay;
  jutsu.value = settings.jutsu;
  for (const block of document.querySelectorAll<HTMLElement>("[data-jutsu]")) block.hidden = block.dataset.jutsu !== settings.jutsu;
  const crow = settings.jutsus.crowVanish;
  eyes.value = crow.eyes;
  crows.checked = crow.crows;
  genjutsu.checked = crow.genjutsu;
  chakra.checked = settings.jutsus.shadowClones.chakra;
  const blade = settings.jutsus.lightningBlade;
  bladeDim.checked = blade.dim;
  bladeLight.checked = blade.faceLight;
  bladeSparks.checked = blade.sparks;
  sound.checked = settings.sound.enabled;
  volume.value = String(Math.round(settings.sound.volume * 100));
  monitor.checked = settings.sound.monitor;
  monitor.disabled = !settings.sound.enabled;
  volume.disabled = !settings.sound.enabled;
  showVolume();
}

function showVolume() {
  volumeValue.textContent = `${volume.value}%`;
  volume.setAttribute("aria-valuetext", `${volume.value}%`);
}

// Every change stores the whole object; a failed write shows what storage holds again.
function save(next: Settings) {
  settings = next;
  showSettings();
  chrome.storage.local.set({ [SETTINGS_KEY]: next }).catch(load);
}

const crowWith = (patch: Partial<Settings["jutsus"]["crowVanish"]>): Settings => ({
  ...settings,
  jutsus: { ...settings.jutsus, crowVanish: { ...settings.jutsus.crowVanish, ...patch } },
});

const bladeWith = (patch: Partial<Settings["jutsus"]["lightningBlade"]>): Settings => ({
  ...settings,
  jutsus: { ...settings.jutsus, lightningBlade: { ...settings.jutsus.lightningBlade, ...patch } },
});

// The controls stay disabled until the stored values are shown, so a click cannot be overwritten by the read.
// A failed read keeps them disabled: a write from the defaults would overwrite the stored settings.
function load() {
  for (const control of controls) control.disabled = true;
  chrome.storage.local.get(SETTINGS_KEY).then(
    (stored) => {
      settings = readSettings(stored[SETTINGS_KEY]);
      for (const control of controls) control.disabled = false;
      settingsError.hidden = true;
      showSettings();
    },
    () => (settingsError.hidden = false),
  );
}
load();
debug.addEventListener("change", () => save({ ...settings, debugOverlay: debug.checked }));
jutsu.addEventListener("change", () => save({ ...settings, jutsu: jutsu.value as JutsuId }));
eyes.addEventListener("change", () => save(crowWith({ eyes: eyes.value as EyesStyle })));
crows.addEventListener("change", () => save(crowWith({ crows: crows.checked })));
genjutsu.addEventListener("change", () => save(crowWith({ genjutsu: genjutsu.checked })));
chakra.addEventListener("change", () => save({ ...settings, jutsus: { ...settings.jutsus, shadowClones: { chakra: chakra.checked } } }));
bladeDim.addEventListener("change", () => save(bladeWith({ dim: bladeDim.checked })));
bladeLight.addEventListener("change", () => save(bladeWith({ faceLight: bladeLight.checked })));
bladeSparks.addEventListener("change", () => save(bladeWith({ sparks: bladeSparks.checked })));
sound.addEventListener("change", () => save({ ...settings, sound: { ...settings.sound, enabled: sound.checked } }));
monitor.addEventListener("change", () => save({ ...settings, sound: { ...settings.sound, monitor: monitor.checked } }));
volume.addEventListener("input", showVolume);
volume.addEventListener("change", () => save({ ...settings, sound: { ...settings.sound, volume: Number(volume.value) / 100 } }));

// Recorded gestures: a 3 s countdown in the popup, then the engine records 2 s and replies.
const RECORD_TIMEOUT_MS = 4000;
const COUNTDOWN_S = 3;
const gestureMessage = $("gesture-message");
const gestureRows: { jutsu: RecordedJutsu; label: string; status: HTMLElement; button: HTMLButtonElement }[] = [
  { jutsu: "shadowClones", label: "Shadow clones", status: $("clones-status"), button: $<HTMLButtonElement>("record-clones") },
  { jutsu: "lightningBlade", label: "Lightning blade", status: $("blade-status"), button: $<HTMLButtonElement>("record-blade") },
];

function askGesture(type: typeof GESTURE_STATUS | typeof GESTURE_RECORD, jutsu?: RecordedJutsu): Promise<GestureReply | null> {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), type === GESTURE_RECORD ? RECORD_TIMEOUT_MS : REPLY_TIMEOUT_MS));
  const reply = chrome.runtime.sendMessage({ type, jutsu }).then((r: GestureReply | undefined) => r ?? null, () => null);
  return Promise.race([reply, timeout]);
}

function showGestureStatus(reply: GestureReply | null) {
  for (const row of gestureRows) {
    const info = reply?.recorded[row.jutsu];
    row.status.textContent = !reply ? "" : info ? `recorded, ${info.hands} hand${info.hands > 1 ? "s" : ""}` : "not recorded";
    row.button.textContent = info ? "Re-record" : "Record";
    row.button.setAttribute("aria-label", `${row.button.textContent} ${row.label.toLowerCase()}`);
  }
}

function showGestureMessage(text: string, kind: "warn" | "error" | "success" | "info") {
  gestureMessage.textContent = text;
  gestureMessage.dataset.kind = kind;
}

async function record(row: (typeof gestureRows)[number]) {
  for (const r of gestureRows) r.button.disabled = true;
  // The empty-room photo would catch the pose.
  button.disabled = true;
  for (let s = COUNTDOWN_S; s > 0; s--) {
    showGestureMessage(`${row.label}: get in pose, ${s}`, "info");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  showGestureMessage(`${row.label}: hold it...`, "info");
  const reply = await askGesture(GESTURE_RECORD, row.jutsu);
  if (!reply) showGestureMessage("Open a Meet call with your camera on.", "warn");
  else if (reply.error) showGestureMessage(`${row.label}: ${reply.error}.`, "error");
  else showGestureMessage(`${row.label} recorded.`, "success");
  // A late reply may still have saved: ask again for what is stored.
  showGestureStatus(reply ?? (await askGesture(GESTURE_STATUS)));
  for (const r of gestureRows) r.button.disabled = false;
  render();
  row.button.focus();
}

for (const row of gestureRows) row.button.addEventListener("click", () => record(row));
askGesture(GESTURE_STATUS).then(showGestureStatus);
