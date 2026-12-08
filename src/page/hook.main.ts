import { createFrameRelay } from "../core/frameRelay";
import type { Recording } from "../core/recorder";
import { connectEngine } from "./engineClient";
import { installHook, type Pipeline } from "./hook";

declare const MediaStreamTrackProcessor: {
  new (init: { track: MediaStreamTrack }): { readable: ReadableStream<VideoFrame> };
};
declare const MediaStreamTrackGenerator: {
  new (init: { kind: "video" }): MediaStreamTrack & { writable: WritableStream<VideoFrame> };
};

const ENGINE_TIMEOUT_MS = 500;
const STATS_EVERY_MS = 5000;

let currentEngine: ReturnType<typeof connectEngine> | null = null;

function download(recording: Recording) {
  const blob = new Blob([JSON.stringify(recording)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `vanishcam-hands-${Date.now()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  console.info(`[vanishcam] recorded ${recording.frames.length} frames`);
}

// Dev tool, from the Meet console: vanishcam.record(5) saves 5 s of hand landmarks as a fixture.
(window as unknown as { vanishcam: unknown }).vanishcam = {
  record(seconds = 5) {
    if (!(seconds > 0 && seconds <= 30)) return console.info("[vanishcam] record(seconds): 0 < seconds <= 30");
    const ok = currentEngine?.record(seconds * 1000) ?? false;
    console.info(ok ? `[vanishcam] recording ${seconds} s` : "[vanishcam] engine not ready, turn the camera on");
  },
};

function createEnginePipeline(raw: MediaStreamTrack): Pipeline {
  const processor = new MediaStreamTrackProcessor({ track: raw });
  const generator = new MediaStreamTrackGenerator({ kind: "video" });
  const abort = new AbortController();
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
        console.info(`[vanishcam] processed ${fps.toFixed(1)} fps, round trip ${(roundTripMs / processed).toFixed(1)} ms`);
        statsStartMs = now;
        processed = 0;
        roundTripMs = 0;
      }
    },
    onRecording: download,
    onFail(err) {
      console.error("[vanishcam] engine failed, falling back to the raw camera", err);
      relay.fail();
    },
  });

  currentEngine = engine;

  const transformer = new TransformStream<VideoFrame, VideoFrame>({
    transform(frame, controller) {
      const now = performance.now();
      const { send, output } = relay.onRaw(now);
      if (send) engine.send(frame.clone(), now);
      if (output === "processed" && latest) {
        shown?.close();
        shown = latest;
        latest = null;
      }
      if (output !== "raw" && shown) {
        controller.enqueue(new VideoFrame(shown, { timestamp: frame.timestamp }));
        frame.close();
      } else {
        controller.enqueue(frame);
      }
    },
  });

  processor.readable
    .pipeThrough(transformer, { signal: abort.signal })
    .pipeTo(generator.writable, { signal: abort.signal })
    .catch(() => {});

  return {
    output: generator,
    close() {
      abort.abort();
      engine.close();
      if (currentEngine === engine) currentEngine = null;
      latest?.close();
      shown?.close();
    },
  };
}

// M0 probe: Meet's CSP decides whether wasm could also run in the page itself.
WebAssembly.compile(new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])).then(
  () => console.info("[vanishcam] wasm in page: allowed"),
  (err) => console.info("[vanishcam] wasm in page: blocked", err),
);

if (typeof MediaStreamTrackProcessor === "function" && typeof MediaStreamTrackGenerator === "function") {
  installHook(navigator.mediaDevices, {
    createPipeline: createEnginePipeline,
    createStream: (tracks) => new MediaStream(tracks),
  });
} else {
  console.warn("[vanishcam] insertable streams unavailable, camera left untouched");
}
