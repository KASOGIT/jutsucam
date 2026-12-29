import { BACKGROUND_KEY, BACKGROUND_MAX_EDGE, BACKGROUND_QUALITY, fitWithin, readBackground } from "../core/background";
import { initialPanel, panelReducer, shownPhoto, type PanelEvent, type PlateReply } from "../core/capturePanel";
import { DEFAULT_SETTINGS, pauseBadge, readSettings, SETTINGS_KEY, type EyesStyle, type Settings } from "../core/settings";
import { ENGINE_GESTURES_KEY, ENGINE_PLATE_KEY, GESTURE_ADD_STEP, GESTURE_DELETE, GESTURE_RECORD, GESTURE_STATUS, PLATE_CAPTURE, PLATE_STATUS, type GestureReply, type PlateCommand } from "../engine/protocol";
import { MAX_STEPS, type RecordedJutsu } from "../core/gesture";
import { jutsuStatus, nextTab, readEngineStatus, type EngineStatus } from "../core/popupView";
import { requestEngine } from "../engine/requestChannel";

const REPLY_TIMEOUT_MS = 2000;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const preview = $<HTMLImageElement>("preview");
const empty = $("empty");
const countdown = $("countdown");
const message = $("message");
const button = $<HTMLButtonElement>("capture");
const picturePick = $<HTMLButtonElement>("picture-pick");
const pictureRemove = $<HTMLButtonElement>("picture-remove");
const pictureFile = $<HTMLInputElement>("picture-file");
const pausedPicture = $("paused-picture");
const usePicture = $<HTMLInputElement>("use-picture");
const usePictureRow = $("use-picture-row");
const paused = $<HTMLInputElement>("paused");
const pausedNote = $("paused-note");
const debug = $<HTMLInputElement>("debug");
const consoleLogs = $<HTMLInputElement>("console-logs");
const eyes = $<HTMLSelectElement>("eyes");
const crows = $<HTMLInputElement>("crows");
const genjutsu = $<HTMLInputElement>("genjutsu");
const chakra = $<HTMLInputElement>("chakra");
const charm = $<HTMLInputElement>("charm");
const monitor = $<HTMLInputElement>("monitor");
const bladeDim = $<HTMLInputElement>("blade-dim");
const bladeLight = $<HTMLInputElement>("blade-light");
const bladeSparks = $<HTMLInputElement>("blade-sparks");
const sound = $<HTMLInputElement>("sound");
const volume = $<HTMLInputElement>("volume");
const volumeValue = $<HTMLOutputElement>("volume-value");
const settingsError = $("settings-error");
// The picture button too: choosing one saves the switch on, which needs the stored settings first.
const controls = [paused, usePicture, picturePick, debug, consoleLogs, eyes, crows, genjutsu, chakra, charm, bladeDim, bladeLight, bladeSparks, sound, monitor, volume];

let state = initialPanel;
let plateKnown = false;
// What the engine last stored: shown until (or instead of) a live answer from a Meet tab.
let stored: EngineStatus | null = null;
let timer: ReturnType<typeof setInterval> | undefined;

// The engine iframe in a Meet tab answers; no Meet tab, or none with a live camera, means null.
function ask(type: PlateCommand): Promise<PlateReply | null> {
  return requestEngine(chrome.storage, { type }, REPLY_TIMEOUT_MS) as Promise<PlateReply | null>;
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
  // The picture stands in for the room photo, so it is the one shown.
  const photo = shownPhoto(state);
  const pictureShown = photo !== undefined && photo === state.picture;
  preview.hidden = !photo;
  if (photo) preview.src = photo;
  preview.alt = pictureShown ? "Background picture" : "Stored empty-room photo";
  empty.hidden = Boolean(photo);
  picturePick.textContent = state.picture ? "Change picture" : "Use a picture";
  pictureRemove.hidden = !state.picture;
  usePictureRow.hidden = !state.picture;
  usePicture.checked = state.usePicture;
  pausedPicture.hidden = !pictureShown;
  // Live regions stay in the DOM and only change text, so screen readers announce them.
  countdown.textContent = state.phase === "idle" ? "" : state.phase === "counting" ? String(state.remaining) : "...";
  message.textContent = state.message?.text ?? "";
  if (state.message) message.dataset.kind = state.message.kind;
  const wasDisabled = button.disabled;
  button.disabled = state.phase !== "idle";
  if (wasDisabled && !button.disabled) button.focus();
  button.textContent = state.hasPlate ? "Recapture empty room" : "Capture empty room";
  showGestureStatus(gestureReply);
}

// Tabs (ARIA tabs pattern): only the selected tab is in the tab order; the arrows, Home and End move.
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
function selectTab(index: number, focus: boolean) {
  tabs.forEach((tab, i) => {
    const selected = i === index;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(tab.getAttribute("aria-controls")!).hidden = !selected;
  });
  if (focus) tabs[index].focus();
}
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => selectTab(i, false));
  tab.addEventListener("keydown", (event) => {
    const next = nextTab(i, event.key, tabs.length);
    if (next === null) return;
    event.preventDefault();
    selectTab(next, true);
  });
});

button.addEventListener("click", () => dispatch({ type: "start" }));

// Shrunk and re-encoded as JPEG here, so the engines get a small, decodable picture.
async function encodePicture(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const { width, height } = fitWithin(bitmap.width, bitmap.height, BACKGROUND_MAX_EDGE);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", BACKGROUND_QUALITY);
}

async function choosePicture(file: File) {
  let dataUrl: string | null;
  try {
    dataUrl = readBackground(await encodePicture(file));
  } catch {
    return dispatch({ type: "pictureError", text: "This file is not a picture the browser can open." });
  }
  if (!dataUrl) return dispatch({ type: "pictureError", text: "This picture is too large: try a smaller one." });
  try {
    await chrome.storage.local.set({ [BACKGROUND_KEY]: dataUrl });
  } catch (err) {
    return dispatch({ type: "pictureError", text: `Picture not saved: ${err}` });
  }
  dispatch({ type: "picture", dataUrl, chosen: true });
  if (!settings.usePicture) save({ ...settings, usePicture: true });
}

// Firefox closes a toolbar popup when the file dialog takes focus, and the chosen file never
// arrives: there the popup page opens in a tab, where the dialog works.
const pickInTab = navigator.userAgent.includes("Firefox") && !new URLSearchParams(location.search).has("tab");
picturePick.addEventListener("click", () => {
  if (!pickInTab) return pictureFile.click();
  chrome.tabs.create({ url: chrome.runtime.getURL("popup.html?tab") });
  window.close();
});
pictureFile.addEventListener("change", () => {
  const file = pictureFile.files?.[0];
  pictureFile.value = "";
  if (file) choosePicture(file);
});
pictureRemove.addEventListener("click", () => {
  chrome.storage.local.remove(BACKGROUND_KEY).then(
    () => {
      dispatch({ type: "picture", dataUrl: null, chosen: true });
      picturePick.focus();
    },
    (err) => dispatch({ type: "pictureError", text: `Picture not removed: ${err}` }),
  );
});
chrome.storage.local.get(BACKGROUND_KEY).then((got) => dispatch({ type: "picture", dataUrl: readBackground(got[BACKGROUND_KEY]), chosen: false }));
ask(PLATE_STATUS).then((reply) => {
  // Without an answer the photo is unknown: crow vanish must not claim it is missing.
  plateKnown = reply !== null && !reply.error;
  dispatch({ type: "status", reply });
});


let settings: Settings = DEFAULT_SETTINGS;

function showSettings() {
  // The Room tab follows the stored switch: its preview and room-photo warning depend on it.
  if (state.usePicture !== settings.usePicture) dispatch({ type: "usePicture", on: settings.usePicture });
  paused.checked = settings.paused;
  pausedNote.hidden = !settings.paused;
  // The background owns the badge; this covers a suspended Firefox event page that a storage change may not wake.
  chrome.action.setBadgeText({ text: pauseBadge(settings) }).catch(() => {});
  // A hidden element referenced by aria-describedby is still read: describe the switch only while paused.
  if (settings.paused) paused.setAttribute("aria-describedby", "paused-note");
  else paused.removeAttribute("aria-describedby");
  debug.checked = settings.debugOverlay;
  consoleLogs.checked = settings.consoleLogs;
  const crow = settings.jutsus.crowVanish;
  eyes.value = crow.eyes;
  crows.checked = crow.crows;
  genjutsu.checked = crow.genjutsu;
  chakra.checked = settings.jutsus.shadowClones.chakra;
  charm.checked = settings.jutsus.shadowClones.charm;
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
paused.addEventListener("change", () => save({ ...settings, paused: paused.checked }));
usePicture.addEventListener("change", () => save({ ...settings, usePicture: usePicture.checked }));
debug.addEventListener("change", () => save({ ...settings, debugOverlay: debug.checked }));
consoleLogs.addEventListener("change", () => save({ ...settings, consoleLogs: consoleLogs.checked }));
eyes.addEventListener("change", () => save(crowWith({ eyes: eyes.value as EyesStyle })));
crows.addEventListener("change", () => save(crowWith({ crows: crows.checked })));
genjutsu.addEventListener("change", () => save(crowWith({ genjutsu: genjutsu.checked })));
chakra.addEventListener("change", () => save({ ...settings, jutsus: { ...settings.jutsus, shadowClones: { ...settings.jutsus.shadowClones, chakra: chakra.checked } } }));
charm.addEventListener("change", () => save({ ...settings, jutsus: { ...settings.jutsus, shadowClones: { ...settings.jutsus.shadowClones, charm: charm.checked } } }));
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
let gestureReply: GestureReply | null = null;
const gestureRows: { jutsu: RecordedJutsu; label: string; status: HTMLElement; button: HTMLButtonElement; add: HTMLButtonElement; remove: HTMLButtonElement }[] = [
  { jutsu: "crowVanish", label: "Crow vanish", status: $("vanish-status"), button: $<HTMLButtonElement>("record-vanish"), add: $<HTMLButtonElement>("add-vanish"), remove: $<HTMLButtonElement>("delete-vanish") },
  { jutsu: "shadowClones", label: "Shadow clones", status: $("clones-status"), button: $<HTMLButtonElement>("record-clones"), add: $<HTMLButtonElement>("add-clones"), remove: $<HTMLButtonElement>("delete-clones") },
  { jutsu: "lightningBlade", label: "Lightning blade", status: $("blade-status"), button: $<HTMLButtonElement>("record-blade"), add: $<HTMLButtonElement>("add-blade"), remove: $<HTMLButtonElement>("delete-blade") },
  { jutsu: "substitution", label: "Substitution", status: $("substitution-status"), button: $<HTMLButtonElement>("record-substitution"), add: $<HTMLButtonElement>("add-substitution"), remove: $<HTMLButtonElement>("delete-substitution") },
  { jutsu: "fireball", label: "Fireball", status: $("fireball-status"), button: $<HTMLButtonElement>("record-fireball"), add: $<HTMLButtonElement>("add-fireball"), remove: $<HTMLButtonElement>("delete-fireball") },
  { jutsu: "hologram", label: "Hologram", status: $("hologram-status"), button: $<HTMLButtonElement>("record-hologram"), add: $<HTMLButtonElement>("add-hologram"), remove: $<HTMLButtonElement>("delete-hologram") },
  { jutsu: "dustCube", label: "Dust cube", status: $("dustCube-status"), button: $<HTMLButtonElement>("record-dustCube"), add: $<HTMLButtonElement>("add-dustCube"), remove: $<HTMLButtonElement>("delete-dustCube") },
  { jutsu: "vortexVanish", label: "Vortex vanish", status: $("vortexVanish-status"), button: $<HTMLButtonElement>("record-vortexVanish"), add: $<HTMLButtonElement>("add-vortexVanish"), remove: $<HTMLButtonElement>("delete-vortexVanish") },
  { jutsu: "reaperSeal", label: "Reaper seal", status: $("reaperSeal-status"), button: $<HTMLButtonElement>("record-reaperSeal"), add: $<HTMLButtonElement>("add-reaperSeal"), remove: $<HTMLButtonElement>("delete-reaperSeal") },
];

function askGesture(type: typeof GESTURE_STATUS | typeof GESTURE_RECORD | typeof GESTURE_ADD_STEP | typeof GESTURE_DELETE, jutsu?: RecordedJutsu, delayMs = 0): Promise<GestureReply | null> {
  const timeoutMs = delayMs + (type === GESTURE_RECORD || type === GESTURE_ADD_STEP ? RECORD_TIMEOUT_MS : REPLY_TIMEOUT_MS);
  return requestEngine(chrome.storage, { type, jutsu, delayMs }, timeoutMs) as Promise<GestureReply | null>;
}

function showGestureStatus(reply: GestureReply | null) {
  gestureReply = reply;
  // The engine's answer replaces what was stored at opening, so a deleted gesture does not come back once the call is closed.
  if (reply) stored = { plate: stored?.plate ?? null, gestures: reply.recorded };
  for (const row of gestureRows) {
    row.status.textContent = jutsuStatus(row.jutsu, reply?.recorded ?? stored?.gestures ?? null, state.hasPlate || (state.picture !== undefined && state.usePicture) || (plateKnown ? false : (stored?.plate ?? true)));
    const info = (reply?.recorded ?? stored?.gestures)?.[row.jutsu];
    const recorded = info !== undefined;
    row.button.textContent = recorded ? "Re-record gesture" : "Record gesture";
    row.add.hidden = !recorded || (info.steps ?? 1) >= MAX_STEPS;
    if (!recorded) disarmDelete(row);
    row.remove.hidden = !recorded;
  }
}

function showGestureMessage(text: string, kind: "warn" | "error" | "success" | "info") {
  gestureMessage.textContent = text;
  gestureMessage.dataset.kind = kind;
}

function setGestureButtonsDisabled(disabled: boolean) {
  for (const r of gestureRows) {
    r.button.disabled = disabled;
    r.add.disabled = disabled;
    r.remove.disabled = disabled;
  }
}

// Shown under the buttons pressed: at the bottom of the list it is out of view. Emptied before the
// move and filled a frame later, so screen readers announce the moved live region.
async function moveGestureMessage(row: (typeof gestureRows)[number]) {
  gestureMessage.textContent = "";
  row.button.parentElement!.after(gestureMessage);
  await new Promise(requestAnimationFrame);
}

// append: the step goes at the end of the combination; otherwise it starts the combination over.
async function record(row: (typeof gestureRows)[number], append = false) {
  setGestureButtonsDisabled(true);
  await moveGestureMessage(row);
  // The empty-room photo would catch the pose.
  button.disabled = true;
  // Asked at once with the countdown as a delay, so the engine blocks every jutsu while you get in pose.
  const pending = askGesture(append ? GESTURE_ADD_STEP : GESTURE_RECORD, row.jutsu, COUNTDOWN_S * 1000);
  for (let s = COUNTDOWN_S; s > 0; s--) {
    showGestureMessage(`${row.label}: get in pose, ${s}`, "info");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  showGestureMessage(`${row.label}: hold it...`, "info");
  const reply = await pending;
  // Opening another row during the recording closes this one (the rows are an accordion).
  row.button.closest("details")!.open = true;
  if (!reply) showGestureMessage("Open a Meet, Discord or Teams call with your camera on.", "warn");
  else if (reply.error) showGestureMessage(`${row.label}: ${reply.error}.`, "error");
  else if (append) showGestureMessage(`${row.label}: step ${reply.recorded[row.jutsu]?.steps ?? 1} recorded.`, "success");
  else showGestureMessage(`${row.label} recorded.`, "success");
  // A late reply may still have saved: ask again for what is stored.
  showGestureStatus(reply ?? (await askGesture(GESTURE_STATUS)));
  setGestureButtonsDisabled(false);
  render();
  (append && !row.add.hidden ? row.add : row.button).focus();
}

// Deleting takes a second click within a few seconds: a gesture lost by mistake means posing again.
const DELETE_CONFIRM_MS = 3000;
const deleteTimers = new Map<RecordedJutsu, ReturnType<typeof setTimeout>>();

function disarmDelete(row: (typeof gestureRows)[number]) {
  clearTimeout(deleteTimers.get(row.jutsu));
  deleteTimers.delete(row.jutsu);
  row.remove.textContent = "Delete gesture";
}

async function deleteGesture(row: (typeof gestureRows)[number]) {
  if (!deleteTimers.has(row.jutsu)) {
    row.remove.textContent = "Click again to delete";
    const prompt = `${row.label}: click again to delete the gesture.`;
    const expire = () => {
      disarmDelete(row);
      if (gestureMessage.textContent === prompt) gestureMessage.textContent = "";
    };
    deleteTimers.set(row.jutsu, setTimeout(expire, DELETE_CONFIRM_MS));
    // Also in the live region: a changed button label is not always read out.
    await moveGestureMessage(row);
    if (deleteTimers.has(row.jutsu)) showGestureMessage(prompt, "info");
    return;
  }
  disarmDelete(row);
  setGestureButtonsDisabled(true);
  await moveGestureMessage(row);
  const reply = await askGesture(GESTURE_DELETE, row.jutsu);
  row.button.closest("details")!.open = true;
  if (!reply) showGestureMessage("Open a Meet, Discord or Teams call to delete a gesture.", "warn");
  else if (reply.error) showGestureMessage(`${row.label}: ${reply.error}.`, "error");
  else showGestureMessage(row.jutsu === "crowVanish" ? "Crow vanish: gesture deleted, the Tiger seal starts it again." : `${row.label}: gesture deleted.`, "success");
  // A late reply may still have deleted: ask again for what is stored.
  showGestureStatus(reply ?? (await askGesture(GESTURE_STATUS)));
  setGestureButtonsDisabled(false);
  render();
  // The delete button is hidden once the gesture is gone.
  row.button.focus();
}

for (const row of gestureRows) {
  row.button.addEventListener("click", () => record(row));
  row.add.addEventListener("click", () => record(row, true));
  // The second click of a double-click does not confirm the delete.
  row.remove.addEventListener("click", (e) => {
    if (e.detail <= 1) deleteGesture(row);
  });
  // Nor does a held Enter, which clicks again at each key repeat, then on the record button once it has the focus.
  for (const b of [row.button, row.add, row.remove]) b.addEventListener("keydown", (e) => e.repeat && e.preventDefault());
}
chrome.storage.local.get([ENGINE_GESTURES_KEY, ENGINE_PLATE_KEY]).then((got) => {
  stored = readEngineStatus(got[ENGINE_GESTURES_KEY], got[ENGINE_PLATE_KEY]);
  showGestureStatus(gestureReply);
});
askGesture(GESTURE_STATUS).then(showGestureStatus);
// Last: render reads the gesture rows declared above.
render();
