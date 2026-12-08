import type { PlateReply } from "../core/capturePanel";
import { createEffectController } from "../core/effectController";
import { createPlateStore, type Plate } from "../core/plateStore";
import { createSignSealDetector, type SignSample } from "../core/signSeal";
import { letterboxSize, signName, YOLOX_SIZE } from "../core/yolox";
import { createVanishStateMachine } from "../core/vanishStateMachine";
import { CONNECT, packFrame, unpackFrame, type EngineMessage, type SignerReply, type SignerRequest, type TransportMode, PLATE_CAPTURE, PLATE_STATUS, type PlateRequest, type PlateWorkerReply } from "./protocol";
import { idbPlateBackend } from "./idbPlateBackend";

const canvas = new OffscreenCanvas(1, 1);
// Buffer transport reads the pixels back every frame.
const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
let port: MessagePort | null = null;
let mode: TransportMode = "buffer";
let lastReportMs = 0;
let seal = createSignSealDetector();
let signer: Worker | null = null;
let signerState: "loading" | "ready" | "failed" = "loading";
// Ids only grow and a CONNECT clears the pending one, so a reply from an earlier session is dropped.
let nextSignId = 0;
let pendingSignId: number | null = null;
let freshSign: SignSample | null = null;
let shownSign: SignSample | null = null;
let signMs: number[] = [];
const signCanvas = new OffscreenCanvas(YOLOX_SIZE, YOLOX_SIZE);
const signCtx = signCanvas.getContext("2d", { willReadFrequently: true })!;
const plates = createPlateStore(idbPlateBackend());
let plate: Plate | null = null;
const plateLoading = plates.load().then((p) => (plate = p));
let pendingCaptures: number[] = [];
let lastFrameMs = -Infinity;
const CAMERA_LIVE_MS = 1000;
const PREVIEW_WIDTH = 240;
const hasPlate = () => plate !== null;
let machine = createVanishStateMachine({ hasPlate });
let effects = createEffectController();

// A new connection is a new camera session: no state carries over from the previous one.
function resetSession() {
  // A capture asked for in the previous session must not grab the first frame of the next one.
  for (const id of pendingCaptures) replyPlate(id, null);
  pendingCaptures = [];
  pendingSignId = null;
  seal = createSignSealDetector();
  freshSign = null;
  shownSign = null;
  machine = createVanishStateMachine({ hasPlate });
  effects = createEffectController();
}

const send = (msg: EngineMessage, transfer: Transferable[] = []) => port?.postMessage(msg, transfer);
const log = (message: string) => send({ type: "log", message });
const fail = (err: unknown) => send({ type: "error", message: String(err) });

const replyPlate = (id: number, reply: PlateReply | null) => self.postMessage({ type: "plate", id, reply } satisfies PlateWorkerReply);

async function preview(p: Plate): Promise<string> {
  const height = Math.round((p.height * PREVIEW_WIDTH) / p.width);
  const full = new OffscreenCanvas(p.width, p.height);
  full.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  const small = new OffscreenCanvas(PREVIEW_WIDTH, height);
  small.getContext("2d")!.drawImage(full, 0, 0, PREVIEW_WIDTH, height);
  const blob = await small.convertToBlob({ type: "image/jpeg", quality: 0.8 });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function plateStatus(): Promise<PlateReply> {
  await plateLoading;
  return plate ? { has: true, preview: await preview(plate) } : { has: false };
}

async function onPlateRequest({ type, id }: PlateRequest) {
  if (type !== PLATE_CAPTURE) return replyPlate(id, await plateStatus());
  if (performance.now() - lastFrameMs > CAMERA_LIVE_MS) return replyPlate(id, null);
  pendingCaptures.push(id);
}

// The raw frame, before any overlay, becomes the plate.
async function capturePlate(ids: number[]) {
  const { width, height } = canvas;
  const next: Plate = { width, height, data: ctx.getImageData(0, 0, width, height).data };
  try {
    await plates.save(next);
  } catch (err) {
    for (const id of ids) replyPlate(id, { has: hasPlate(), error: `plate not saved: ${err}` });
    return;
  }
  plate = next;
  const status = await plateStatus().catch((err) => ({ has: true, error: `plate saved, preview failed: ${err}` }));
  for (const id of ids) replyPlate(id, status);
}

function startSigner() {
  signer = new Worker(new URL("./signer.js", self.location.href).href);
  signer.onmessage = (event: MessageEvent<SignerReply>) => {
    const msg = event.data;
    if (msg.type === "ready") {
      signerState = "ready";
      log("hand-sign model ready");
    } else if (msg.type === "failed") {
      signerState = "failed";
      log(`hand-sign model failed: ${msg.message}`);
    } else if (msg.id === pendingSignId) {
      pendingSignId = null;
      if (msg.type === "error") return fail(msg.message);
      signMs.push(msg.ms);
      freshSign = msg.sample;
      shownSign = msg.sample;
    }
  };
  signer.onerror = (event) => {
    signerState = "failed";
    log(`hand-sign worker error: ${event.message}`);
  };
}

// One request in flight at a time; its result feeds the seal on the next frame after it lands.
function runSigner(frame: VideoFrame) {
  if (!signer || signerState !== "ready" || pendingSignId !== null) return;
  const { width, height } = letterboxSize(frame.displayWidth, frame.displayHeight);
  signCtx.fillStyle = "rgb(114, 114, 114)";
  signCtx.fillRect(0, 0, YOLOX_SIZE, YOLOX_SIZE);
  signCtx.drawImage(frame, 0, 0, width, height);
  const pixels = signCtx.getImageData(0, 0, YOLOX_SIZE, YOLOX_SIZE).data.buffer;
  pendingSignId = nextSignId++;
  signer.postMessage({ id: pendingSignId, pixels } satisfies SignerRequest, [pixels]);
}

function draw(frame: VideoFrame, t: number) {
  if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
    canvas.width = frame.displayWidth;
    canvas.height = frame.displayHeight;
  }
  const { width, height } = canvas;
  ctx.drawImage(frame, 0, 0, width, height);
  if (pendingCaptures.length) {
    capturePlate(pendingCaptures);
    pendingCaptures = [];
  }
  ctx.fillStyle = "rgba(0, 0, 180, 0.25)";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "white";
  ctx.fillRect(((t / 4) % (width + 40)) - 40, 0, 40, height);
  ctx.font = "bold 48px sans-serif";
  ctx.fillText(`VANISHCAM M1 (${mode})`, 40, height - 40);

  runSigner(frame);
  const sealed = seal.update(freshSign, t);
  freshSign = null;
  const state = machine.update(sealed, t);
  ctx.font = "bold 64px sans-serif";
  ctx.fillStyle = state === "IDLE" ? "white" : "red";
  ctx.fillText(`${state}${sealed ? "  SEAL" : ""}${plate ? "" : "  NO PLATE"}`, 40, 90);
  ctx.font = "bold 40px monospace";
  ctx.fillStyle = "yellow";
  ctx.fillText(shownSign ? `sign ${signName(shownSign.classId)} ${shownSign.score.toFixed(2)}` : `sign model ${signerState}`, 40, 150);
  const effect = effects.update(state, t);
  ctx.fillText(
    `glow ${effect.glow.toFixed(2)}  vanish ${effect.vanish.toFixed(2)}  face ${effect.face ? "Y" : "N"}  seg ${effect.segmenter ? "Y" : "N"}`,
    40,
    200,
  );

  if (t - lastReportMs > 5000) {
    const avg = (xs: number[]) => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "-");
    log(`sign avg ${avg(signMs)} ms over ${signMs.length} runs`);
    signMs = [];
    lastReportMs = t;
  }
}

async function reply(t: number, timestamp: number) {
  if (mode === "frame") {
    const [msg, transfer] = await packFrame(new VideoFrame(canvas, { timestamp }), "frame", t);
    send(msg, transfer);
    return;
  }
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const init: VideoFrameBufferInit = { format: "RGBA", codedWidth: canvas.width, codedHeight: canvas.height, timestamp };
  send({ type: "frame", t, buffer: data.buffer, init }, [data.buffer]);
}

async function onFrame(msg: Extract<EngineMessage, { type: "frame" }>) {
  lastFrameMs = performance.now();
  const frame = unpackFrame(msg);
  try {
    draw(frame, msg.t);
  } finally {
    frame.close();
  }
  await reply(msg.t, frame.timestamp);
}

function onPortMessage(this: MessagePort, event: MessageEvent<EngineMessage>) {
  if (this !== port) return;
  const msg = event.data;
  if (msg.type === "probe") {
    msg.frame?.close();
    send({ type: "probe", ok: true });
  } else if (msg.type === "mode") {
    mode = msg.mode;
  } else if (msg.type === "frame") {
    onFrame(msg).catch(fail);
  }
}

// One page connection at a time: a new pipeline (camera toggle) replaces the previous port.
self.onmessage = (event: MessageEvent) => {
  if (event.data?.type === PLATE_STATUS || event.data?.type === PLATE_CAPTURE) {
    onPlateRequest(event.data).catch((err) => replyPlate(event.data.id, { has: hasPlate(), error: String(err) }));
    return;
  }
  if (event.data?.type !== CONNECT) return;
  port?.close();
  resetSession();
  port = event.ports[0];
  port.onmessage = onPortMessage;
  // A VideoFrame from another agent cluster cannot be deserialized here: tell the page to copy pixels.
  port.onmessageerror = () => send({ type: "probe", ok: false });
  log("worker connected");
  if (!signer) startSigner();
};
