import { createFrameRelay } from "../core/frameRelay";
import { connectEngine } from "./engineClient";
import { disguised, installHook, type Pipeline } from "./hook";
import { createMicMix, type MicMix } from "./micMix";
import type { SoundCue } from "../core/crowSound";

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

async function createAudioPipeline(raw: MediaStreamTrack): Promise<Pipeline | null> {
  const mix = await createMicMix(raw);
  if (!mix) return null;
  mixes.add(mix);
  for (const [cue, bytes] of soundFiles) mix.load(cue, bytes);
  console.info("[vanishcam] mic mix on");
  return {
    output: mix.output,
    close() {
      mixes.delete(mix);
      mix.close();
    },
  };
}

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
    onSound(cue, bytes) {
      soundFiles.set(cue, bytes);
      for (const mix of mixes) mix.load(cue, bytes);
    },
    onCue(cue) {
      console.info(`[vanishcam] sound: ${cue} on ${mixes.size} mic mix(es)`);
      for (const mix of mixes) mix.play(cue);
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

// Diagnostic: which audio track Meet actually sends.
const describe = (t: MediaStreamTrack | null | undefined, via: string) => {
  if (t?.kind === "audio") console.info(`[vanishcam] sending audio via ${via}: ${disguised.has(t) ? "mix" : "NOT the mix"} (${t.id.slice(0, 8)}, ${t.readyState})`);
};
const addTrack = RTCPeerConnection.prototype.addTrack;
RTCPeerConnection.prototype.addTrack = function (track, ...streams) {
  describe(track, "addTrack");
  return addTrack.call(this, track, ...streams);
};
const addTransceiver = RTCPeerConnection.prototype.addTransceiver;
RTCPeerConnection.prototype.addTransceiver = function (trackOrKind, init) {
  if (typeof trackOrKind !== "string") describe(trackOrKind, "addTransceiver");
  return addTransceiver.call(this, trackOrKind, init);
};
const replaceTrack = RTCRtpSender.prototype.replaceTrack;
RTCRtpSender.prototype.replaceTrack = function (track) {
  describe(track, "replaceTrack");
  return replaceTrack.call(this, track);
};
const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia = (c) => {
  console.info(`[vanishcam] getUserMedia ${JSON.stringify(c)}`);
  return gum(c);
};

if (typeof MediaStreamTrackProcessor === "function" && typeof MediaStreamTrackGenerator === "function") {
  installHook(navigator.mediaDevices, {
    createPipeline: createEnginePipeline,
    createStream: (tracks) => new MediaStream(tracks),
    createAudioPipeline,
  });
} else {
  console.warn("[vanishcam] insertable streams unavailable, camera left untouched");
}
