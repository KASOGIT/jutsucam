import { createFrameRelay } from "../core/frameRelay";
import { connectEngine } from "./engineClient";
import { installHook, type Pipeline } from "./hook";
import { createMicMix, type MicMix } from "./micMix";
import { localPlays, matchGain } from "../core/localSound";
import { crowSoundPlan } from "../core/crowSound";
import { sentEnergy, sentLevel, watchPeerConnections } from "./rtcLevel";
import type { SoundCue } from "../core/crowSound";
import { log } from "./log";
import { pipelineKind } from "../core/pipelineKind";

declare const MediaStreamTrackProcessor: {
  new (init: { track: MediaStreamTrack }): { readable: ReadableStream<VideoFrame> };
};
declare const MediaStreamTrackGenerator: {
  new (init: { kind: "video" }): MediaStreamTrack & { writable: WritableStream<VideoFrame> };
};

const ENGINE_TIMEOUT_MS = 500;
const STATS_EVERY_MS = 5000;

const mixes = new Set<MicMix>();
const soundFiles = new Map<SoundCue, ArrayBuffer>();

// The speaker picked in the call's settings: the site sets it on its own audio elements. "" is the system default.
const callSink = () => [...document.querySelectorAll("audio")].find((a) => a.sinkId)?.sinkId ?? "";

// The local copy's gain, matched after each cue to the level Meet sends for the same effect.
let localGain = 1;
let calibrating = false;
const SAMPLE_MS = 50;

async function calibrate(mix: MicMix, seconds: number) {
  if (calibrating) return;
  calibrating = true;
  try {
    const before = await sentEnergy();
    const end = performance.now() + seconds * 1000;
    let squares = 0;
    let reads = 0;
    while (performance.now() < end) {
      await new Promise((r) => setTimeout(r, SAMPLE_MS));
      squares += mix.effectLevel() ** 2;
      reads++;
    }
    const sent = sentLevel(before, await sentEnergy());
    const effect = reads ? Math.sqrt(squares / reads) : 0;
    const prev = localGain;
    if (sent !== null) localGain = matchGain(sent, effect, localGain);
    log.info(`local sound gain ${prev.toFixed(2)} -> ${localGain.toFixed(2)} (sent ${sent?.toFixed(3) ?? "none"}, effect ${effect.toFixed(3)})`);
  } finally {
    calibrating = false;
  }
}

async function createAudioPipeline(raw: MediaStreamTrack): Promise<Pipeline | null> {
  const mix = await createMicMix(raw);
  if (!mix) return null;
  mixes.add(mix);
  for (const [cue, bytes] of soundFiles) mix.load(cue, bytes);
  log.info("mic mix on");
  return {
    output: mix.output,
    close() {
      mixes.delete(mix);
      mix.close();
    },
  };
}

// The engine round trip shared by both pipelines. step() takes ownership of a raw camera frame and
// returns the frame to show: the raw one, or a copy of the latest processed one with its timestamp.
function createEngineStep() {
  const relay = createFrameRelay({ engineTimeoutMs: ENGINE_TIMEOUT_MS, inFlightTimeoutMs: ENGINE_TIMEOUT_MS });
  let latest: VideoFrame | null = null;
  let shown: VideoFrame | null = null;
  let statsStartMs = -1;
  let processed = 0;
  let roundTripMs = 0;

  const engine = connectEngine({
    onFrame(frame, sentMs) {
      const now = performance.now();
      if (statsStartMs < 0) statsStartMs = now;
      processed += 1;
      roundTripMs += now - sentMs;
      if (!relay.onProcessed(sentMs, now)) return frame.close();
      latest?.close();
      latest = frame;
      if (now - statsStartMs >= STATS_EVERY_MS) {
        const fps = (processed * 1000) / (now - statsStartMs);
        log.info(`processed ${fps.toFixed(1)} fps, round trip ${(roundTripMs / processed).toFixed(1)} ms`);
        statsStartMs = now;
        processed = 0;
        roundTripMs = 0;
      }
    },
    onSound(cue, bytes) {
      soundFiles.set(cue, bytes);
      for (const mix of mixes) mix.load(cue, bytes);
    },
    onCue(cue, volume, monitor) {
      log.info(`cue ${cue} at volume ${volume} to ${mixes.size} mic mix(es), file ${soundFiles.has(cue) ? "yes" : "no"}, local ${monitor ? "on" : "off"}`);
      const local = localPlays(mixes.size, monitor);
      const plan = crowSoundPlan(cue, Math.random);
      [...mixes].forEach((mix, i) => {
        const seconds = mix.play(cue, volume, local[i] ? { sink: callSink(), gain: localGain } : null, plan);
        if (local[i]) void calibrate(mix, seconds);
      });
    },
    onFail(err) {
      log.error("engine failed, falling back to the raw camera", err);
      relay.fail();
    },
  });

  return {
    step(frame: VideoFrame): VideoFrame {
      const now = performance.now();
      const { send, output } = relay.onRaw(now);
      if (send) engine.send(frame.clone(), now);
      if (output === "processed" && latest) {
        shown?.close();
        shown = latest;
        latest = null;
      }
      if (output === "raw" || !shown) return frame;
      const copy = new VideoFrame(shown, { timestamp: frame.timestamp });
      frame.close();
      return copy;
    },
    close() {
      engine.close();
      latest?.close();
      shown?.close();
    },
  };
}

function createEnginePipeline(raw: MediaStreamTrack): Pipeline {
  const processor = new MediaStreamTrackProcessor({ track: raw });
  const generator = new MediaStreamTrackGenerator({ kind: "video" });
  const engine = createEngineStep();
  let closed = false;

  const transformer = new TransformStream<VideoFrame, VideoFrame>({
    transform(frame, controller) {
      if (closed) return frame.close();
      controller.enqueue(engine.step(frame));
    },
  });

  // No abort on close: an aborted pipe drops its queued frames unclosed. The raw track is stopped
  // right after close, which ends the processor stream, and the frames still queued pass through
  // the transform, which closes them.
  processor.readable
    .pipeThrough(transformer)
    .pipeTo(generator.writable)
    .catch(() => {});

  return {
    output: generator,
    close() {
      closed = true;
      engine.close();
    },
  };
}

// Firefox has no MediaStreamTrackProcessor or MediaStreamTrackGenerator on window: a video in the page
// plays the raw track, a timer at the camera's frame rate sends each frame through the engine, and the
// frame to show is drawn on a canvas whose capture track is the output. Not requestVideoFrameCallback:
// Firefox fires it only for a video it paints. The video sits in the page as a 1px, almost transparent
// dot: detached, Firefox treats it as invisible and every read returned the camera's first frame.
// captureStream(0) with requestFrame() captures each draw instead of waiting for a rendering tick.
// requestFrame() is on the stream in Firefox, on the track elsewhere.
function createCanvasPipeline(raw: MediaStreamTrack): Pipeline {
  const engine = createEngineStep();
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([raw]);
  video.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:-1";
  document.documentElement.appendChild(video);
  const canvas = document.createElement("canvas");
  const { width = 640, height = 480, frameRate = 30 } = raw.getSettings();
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const captured = canvas.captureStream(0);
  const output = captured.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
  // The spec and Chrome put requestFrame() on the track; Firefox puts it on the stream.
  const requestFrame =
    typeof output.requestFrame === "function"
      ? () => output.requestFrame()
      : () => (captured as MediaStream & { requestFrame(): void }).requestFrame();
  // The hook replaces stop() on the output; keep the native one so close() really ends the track.
  const stopOutput = output.stop.bind(output);
  let closed = false;

  // Diagnostics, logged every few seconds: does the camera input change, does the canvas sent to the
  // call change. Each is a sum over a 16x9 copy, so a frozen stage keeps the same sum.
  const probe = new OffscreenCanvas(16, 9).getContext("2d", { willReadFrequently: true })!;
  const sum = (source: CanvasImageSource) => {
    probe.drawImage(source, 0, 0, 16, 9);
    return probe.getImageData(0, 0, 16, 9).data.reduce((a, b) => a + b, 0);
  };
  const stats = { drawn: 0, inputChanged: 0, canvasChanged: 0, lastInput: -1, lastCanvas: -1, startMs: performance.now() };
  const track = (input: number, drawn: number) => {
    stats.drawn++;
    if (input !== stats.lastInput) stats.inputChanged++;
    if (drawn !== stats.lastCanvas) stats.canvasChanged++;
    stats.lastInput = input;
    stats.lastCanvas = drawn;
    if (performance.now() - stats.startMs < STATS_EVERY_MS) return;
    log.info(
      `canvas pipeline: drew ${stats.drawn}, input changed ${stats.inputChanged}, canvas changed ${stats.canvasChanged}, ` +
        `video t ${video.currentTime.toFixed(2)} paused ${video.paused} ready ${video.readyState}, output ${output.readyState} muted ${output.muted}`,
    );
    Object.assign(stats, { drawn: 0, inputChanged: 0, canvasChanged: 0, startMs: performance.now() });
  };

  const draw = () => {
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    const input = new VideoFrame(video, { timestamp: Math.round(performance.now() * 1000) });
    const inputSum = sum(input);
    const frame = engine.step(input);
    try {
      if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
        canvas.width = frame.displayWidth;
        canvas.height = frame.displayHeight;
      }
      ctx.drawImage(frame, 0, 0);
      requestFrame();
      track(inputSum, sum(canvas));
    } finally {
      frame.close();
    }
  };
  let failures = 0;
  const timer = setInterval(() => {
    if (closed) return;
    try {
      draw();
    } catch (err) {
      // Logged on the first failure and every 150th after, so a broken stage shows without flooding.
      if (failures++ % 150 === 0) log.error(`canvas pipeline draw failed (${failures} so far)`, err);
    }
  }, 1000 / frameRate);
  log.info(`canvas pipeline started ${width}x${height} at ${frameRate} fps`);
  // Meet often closes a pipeline before its video starts: that aborted play() is expected.
  video.play().catch((err) => {
    if (!closed) log.error("camera video did not play, the output stays blank", err);
  });

  return {
    output,
    close() {
      closed = true;
      clearInterval(timer);
      video.srcObject = null;
      video.remove();
      stopOutput();
      engine.close();
    },
  };
}

// M0 probe: Meet's CSP decides whether wasm could also run in the page itself.
WebAssembly.compile(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])).then(
  () => log.info("wasm in page: allowed"),
  (err) => log.info("wasm in page: blocked", err),
);

const kind = pipelineKind({
  trackProcessor: typeof MediaStreamTrackProcessor === "function",
  trackGenerator: typeof MediaStreamTrackGenerator === "function",
  videoFrame: typeof VideoFrame === "function",
  canvasCapture: "captureStream" in HTMLCanvasElement.prototype,
});

if (kind) {
  log.info(`camera pipeline: ${kind}`);
  watchPeerConnections();
  installHook(navigator.mediaDevices, {
    createPipeline: kind === "insertable" ? createEnginePipeline : createCanvasPipeline,
    createStream: (tracks) => new MediaStream(tracks),
    createAudioPipeline,
  });
} else {
  // No engine connects here, so the setting never arrives: print it as an error.
  log.error("no camera pipeline in this browser (needs insertable streams, or VideoFrame and canvas capture), camera left untouched");
}
