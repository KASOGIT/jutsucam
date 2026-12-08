import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { toHandFrame } from "../core/handFrame";
import { createRecorder } from "../core/recorder";
import { createEffectController } from "../core/effectController";
import { createSignSealDetector, type SignSample } from "../core/signSeal";
import { letterboxSize, signName, YOLOX_SIZE } from "../core/yolox";
import { createVanishStateMachine } from "../core/vanishStateMachine";
import { CONNECT, packFrame, unpackFrame, type EngineMessage, type SignerReply, type SignerRequest, type TransportMode } from "./protocol";

const canvas = new OffscreenCanvas(1, 1);
// Buffer transport reads the pixels back every frame.
const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
let port: MessagePort | null = null;
let mode: TransportMode = "buffer";
let landmarker: HandLandmarker | null = null;
let landmarkerLoading: Promise<void> | null = null;
let detectMs: number[] = [];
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
// No plate capture until slice 3: run the whole sequence so it can be watched on the feed.
let machine = createVanishStateMachine({ hasPlate: () => true });
let effects = createEffectController();
let recorder = createRecorder();
let recordingUntil = -Infinity;
let pendingRecordMs = 0;

// A new connection is a new camera session: no state carries over from the previous one.
function resetSession() {
  pendingSignId = null;
  seal = createSignSealDetector();
  freshSign = null;
  shownSign = null;
  machine = createVanishStateMachine({ hasPlate: () => true });
  effects = createEffectController();
  recorder = createRecorder();
  recordingUntil = -Infinity;
  pendingRecordMs = 0;
}

const send = (msg: EngineMessage, transfer: Transferable[] = []) => port?.postMessage(msg, transfer);
const log = (message: string) => send({ type: "log", message });
const fail = (err: unknown) => send({ type: "error", message: String(err) });

async function loadLandmarker() {
  const vision = await FilesetResolver.forVisionTasks(new URL("./wasm", self.location.href).href);
  const modelAssetPath = new URL("./models/hand_landmarker.task", self.location.href).href;
  for (const delegate of ["GPU", "CPU"] as const) {
    try {
      landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath, delegate },
        runningMode: "VIDEO",
        numHands: 2,
      });
      log(`hand landmarker ready (${delegate})`);
      return;
    } catch (err) {
      log(`hand landmarker ${delegate} failed: ${err}`);
    }
  }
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
  ctx.fillText(`${state}${sealed ? "  SEAL" : ""}`, 40, 90);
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
    log(`detect avg ${avg(detectMs)} ms over ${detectMs.length} frames, sign avg ${avg(signMs)} ms over ${signMs.length} runs`);
    detectMs = [];
    signMs = [];
    lastReportMs = t;
  }
  if (!landmarker) return;
  const start = performance.now();
  const result = landmarker.detectForVideo(frame, t);
  detectMs.push(performance.now() - start);
  const hands = toHandFrame(result, width, height);
  const recording = recorder.push(t, hands);
  if (recording) send({ type: "recording", recording });

  ctx.fillStyle = sealed ? "red" : "lime";
  for (const hand of result.landmarks) {
    for (const p of hand) ctx.fillRect(p.x * width - 5, p.y * height - 5, 10, 10);
  }
  ctx.font = "bold 64px sans-serif";
  if (t < recordingUntil) {
    ctx.fillStyle = "red";
    ctx.fillText("● REC", width - 260, 90);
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
  if (pendingRecordMs) {
    recorder.start(msg.t, pendingRecordMs);
    recordingUntil = msg.t + pendingRecordMs;
    pendingRecordMs = 0;
  }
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
  } else if (msg.type === "record") {
    if (landmarker) pendingRecordMs = msg.ms;
    else log("hand landmarker not ready, nothing recorded");
  }
}

// One page connection at a time: a new pipeline (camera toggle) replaces the previous port.
self.onmessage = (event: MessageEvent) => {
  if (event.data?.type !== CONNECT) return;
  port?.close();
  resetSession();
  port = event.ports[0];
  port.onmessage = onPortMessage;
  // A VideoFrame from another agent cluster cannot be deserialized here: tell the page to copy pixels.
  port.onmessageerror = () => send({ type: "probe", ok: false });
  log("worker connected");
  landmarkerLoading ??= loadLandmarker();
  if (!signer) startSigner();
};
