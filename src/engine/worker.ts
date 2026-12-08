import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { CONNECT, packFrame, unpackFrame, type EngineMessage, type TransportMode } from "./protocol";

const canvas = new OffscreenCanvas(1, 1);
const ctx = canvas.getContext("2d")!;
let port: MessagePort | null = null;
let mode: TransportMode = "buffer";
let landmarker: HandLandmarker | null = null;
let detectMs: number[] = [];
let lastReportMs = 0;

const log = (message: string) => port?.postMessage({ type: "log", message } satisfies EngineMessage);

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
  ctx.fillText(`VANISHCAM M0 worker (${mode})`, 40, height - 40);

  if (!landmarker) return;
  const start = performance.now();
  const result = landmarker.detectForVideo(frame, t);
  detectMs.push(performance.now() - start);
  ctx.fillStyle = "lime";
  for (const hand of result.landmarks) {
    for (const p of hand) ctx.fillRect(p.x * width - 5, p.y * height - 5, 10, 10);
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
    const out = new VideoFrame(canvas, { timestamp });
    const [msg, transfer] = await packFrame(out, "frame", t);
    port!.postMessage(msg, transfer);
    return;
  }
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const init: VideoFrameBufferInit = { format: "RGBA", codedWidth: canvas.width, codedHeight: canvas.height, timestamp };
  port!.postMessage({ type: "frame", t, buffer: data.buffer, init } satisfies EngineMessage, [data.buffer]);
}

function onPortMessage(event: MessageEvent<EngineMessage>) {
  const msg = event.data;
  if (msg.type === "probe") {
    msg.frame?.close();
    port!.postMessage({ type: "probe", ok: true } satisfies EngineMessage);
  } else if (msg.type === "mode") {
    mode = msg.mode;
  } else if (msg.type === "frame") {
    const frame = unpackFrame(msg);
    try {
      draw(frame, msg.t);
      void reply(msg.t, frame.timestamp);
    } finally {
      frame.close();
    }
  }
}

self.onmessage = (event: MessageEvent) => {
  if (event.data?.type !== CONNECT) return;
  port = event.ports[0];
  port.onmessage = onPortMessage;
  // A VideoFrame from another agent cluster cannot be deserialized here: tell the page to copy pixels.
  port.onmessageerror = () => port!.postMessage({ type: "probe", ok: false } satisfies EngineMessage);
  log("worker connected");
  void loadLandmarker();
};
