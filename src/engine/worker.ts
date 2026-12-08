import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { toHandFrame } from "../core/handFrame";
import { createRecorder } from "../core/recorder";
import { createSealDetector, measureSeal } from "../core/sealDetector";
import { createVanishStateMachine } from "../core/vanishStateMachine";
import { CONNECT, packFrame, unpackFrame, type EngineMessage, type TransportMode } from "./protocol";

const canvas = new OffscreenCanvas(1, 1);
// Buffer transport reads the pixels back every frame.
const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
let port: MessagePort | null = null;
let mode: TransportMode = "buffer";
let landmarker: HandLandmarker | null = null;
let landmarkerLoading: Promise<void> | null = null;
let detectMs: number[] = [];
let lastReportMs = 0;
let seal = createSealDetector();
// No plate capture until slice 3: run the whole sequence so it can be watched on the feed.
let machine = createVanishStateMachine({ hasPlate: () => true });
let recorder = createRecorder();
let recordingUntil = -Infinity;
let pendingRecordMs = 0;

// A new connection is a new camera session: no state carries over from the previous one.
function resetSession() {
  seal = createSealDetector();
  machine = createVanishStateMachine({ hasPlate: () => true });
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

  if (!landmarker) return;
  const start = performance.now();
  const result = landmarker.detectForVideo(frame, t);
  detectMs.push(performance.now() - start);
  const hands = toHandFrame(result, width, height);
  const sealed = seal.update(hands, t);
  const state = machine.update(sealed, t);
  const recording = recorder.push(t, hands);
  if (recording) send({ type: "recording", recording });

  ctx.fillStyle = sealed ? "red" : "lime";
  for (const hand of result.landmarks) {
    for (const p of hand) ctx.fillRect(p.x * width - 5, p.y * height - 5, 10, 10);
  }
  ctx.font = "bold 64px sans-serif";
  ctx.fillStyle = state === "IDLE" ? "white" : "red";
  ctx.fillText(`${state}  hands ${hands.hands.length}${sealed ? "  SEAL" : ""}`, 40, 90);
  // Live readout of what the seal rule sees: wrist < 0.9, tips < 0.35 to enter (> 0.55 exits), fingers both.
  const m = measureSeal(hands);
  ctx.font = "bold 40px monospace";
  ctx.fillStyle = "yellow";
  ctx.fillText(
    m
      ? `wrist ${m.wristRatio.toFixed(2)}  tips ${m.tipRatio.toFixed(2)}  fingers ${m.extended.map((e) => (e ? "Y" : "N")).join("")}`
      : `need 2 hands, see ${hands.hands.length}`,
    40,
    150,
  );
  ctx.font = "bold 64px sans-serif";
  if (t < recordingUntil) {
    ctx.fillStyle = "red";
    ctx.fillText("● REC", width - 260, 90);
  }
  if (t - lastReportMs > 5000) {
    const avg = detectMs.reduce((a, b) => a + b, 0) / detectMs.length;
    log(`hands: ${result.landmarks.length}, detect avg ${avg.toFixed(1)} ms over ${detectMs.length} frames`);
    detectMs = [];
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
};
