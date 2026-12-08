import { createFrameRelay } from "../core/frameRelay";
import { connectEngine } from "./engineClient";
import { installHook, type Pipeline } from "./hook";

declare const MediaStreamTrackProcessor: {
  new (init: { track: MediaStreamTrack }): { readable: ReadableStream<VideoFrame> };
};
declare const MediaStreamTrackGenerator: {
  new (init: { kind: "video" }): MediaStreamTrack & { writable: WritableStream<VideoFrame> };
};

const ENGINE_TIMEOUT_MS = 500;

function createEnginePipeline(raw: MediaStreamTrack): Pipeline {
  const processor = new MediaStreamTrackProcessor({ track: raw });
  const generator = new MediaStreamTrackGenerator({ kind: "video" });
  const abort = new AbortController();
  const relay = createFrameRelay({ engineTimeoutMs: ENGINE_TIMEOUT_MS, inFlightTimeoutMs: ENGINE_TIMEOUT_MS });
  let latest: VideoFrame | null = null;
  let shown: VideoFrame | null = null;

  const engine = connectEngine({
    onFrame(frame, sentMs) {
      if (!relay.onProcessed(sentMs, performance.now())) return frame.close();
      latest?.close();
      latest = frame;
    },
    onFail(err) {
      console.error("[vanishcam] engine failed, falling back to the raw camera", err);
      relay.fail();
    },
  });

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
