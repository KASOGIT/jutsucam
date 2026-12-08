import { createFallbackSwitch } from "../core/fallbackSwitch";
import { installHook, type Pipeline } from "./hook";

declare const MediaStreamTrackProcessor: {
  new (init: { track: MediaStreamTrack }): { readable: ReadableStream<VideoFrame> };
};
declare const MediaStreamTrackGenerator: {
  new (init: { kind: "video" }): MediaStreamTrack & { writable: WritableStream<VideoFrame> };
};

const ENGINE_TIMEOUT_MS = 500;

// M0 engine: the raw frame with a moving bar and a label, to prove Meet sends what we generate.
function drawTestPattern(ctx: OffscreenCanvasRenderingContext2D, frame: VideoFrame, tMs: number) {
  const { width, height } = ctx.canvas;
  ctx.drawImage(frame, 0, 0, width, height);
  ctx.fillStyle = "rgba(180, 0, 0, 0.25)";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "white";
  ctx.fillRect(((tMs / 4) % (width + 40)) - 40, 0, 40, height);
  ctx.font = "bold 48px sans-serif";
  ctx.fillText(`VANISHCAM M0 ${Math.floor(tMs / 1000)}s`, 40, height - 40);
}

function createTestPatternPipeline(raw: MediaStreamTrack): Pipeline {
  const processor = new MediaStreamTrackProcessor({ track: raw });
  const generator = new MediaStreamTrackGenerator({ kind: "video" });
  const canvas = new OffscreenCanvas(1, 1);
  const ctx = canvas.getContext("2d")!;
  const fallback = createFallbackSwitch(ENGINE_TIMEOUT_MS);
  const abort = new AbortController();
  let failed = false;

  const transformer = new TransformStream<VideoFrame, VideoFrame>({
    transform(frame, controller) {
      const now = performance.now();
      let out: VideoFrame | null = null;
      if (!failed) {
        try {
          if (canvas.width !== frame.displayWidth || canvas.height !== frame.displayHeight) {
            canvas.width = frame.displayWidth;
            canvas.height = frame.displayHeight;
          }
          drawTestPattern(ctx, frame, now);
          out = new VideoFrame(canvas, { timestamp: frame.timestamp });
          fallback.engineFrame(now);
        } catch (err) {
          console.error("[vanishcam] engine failed, falling back to the raw camera", err);
          out?.close();
          out = null;
          failed = true;
          fallback.fail();
        }
      }
      if (out && fallback.choose(now) === "engine") {
        frame.close();
        controller.enqueue(out);
      } else {
        out?.close();
        controller.enqueue(frame);
      }
    },
  });

  processor.readable
    .pipeThrough(transformer, { signal: abort.signal })
    .pipeTo(generator.writable, { signal: abort.signal })
    .catch(() => {});

  return { output: generator, close: () => abort.abort() };
}

if (typeof MediaStreamTrackProcessor === "function" && typeof MediaStreamTrackGenerator === "function") {
  installHook(navigator.mediaDevices, {
    createPipeline: createTestPatternPipeline,
    createStream: (tracks) => new MediaStream(tracks),
  });
} else {
  console.warn("[vanishcam] insertable streams unavailable, camera left untouched");
}
