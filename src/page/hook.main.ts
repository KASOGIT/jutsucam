import { createFrameRelay } from "../core/frameRelay";
import { connectEngine } from "./engineClient";
import { installHook, type Pipeline } from "./hook";
import { createMicMix, type MicMix } from "./micMix";
import { localPlays, matchGain } from "../core/localSound";
import { crowSoundPlan } from "../core/crowSound";
import { sentEnergy, sentLevel, watchPeerConnections } from "./rtcLevel";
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

// The speaker picked in Meet's settings: Meet sets it on its own audio elements. "" is the system default.
const meetSink = () => [...document.querySelectorAll("audio")].find((a) => a.sinkId)?.sinkId ?? "";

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
    console.info(`[vanishcam] local sound gain ${prev.toFixed(2)} -> ${localGain.toFixed(2)} (sent ${sent?.toFixed(3) ?? "none"}, effect ${effect.toFixed(3)})`);
  } finally {
    calibrating = false;
  }
}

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
  let closed = false;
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
    onCue(cue, volume, monitor) {
      console.info(`[vanishcam] cue ${cue} at volume ${volume} to ${mixes.size} mic mix(es), file ${soundFiles.has(cue) ? "yes" : "no"}, local ${monitor ? "on" : "off"}`);
      const local = localPlays(mixes.size, monitor);
      const plan = crowSoundPlan(cue, Math.random);
      [...mixes].forEach((mix, i) => {
        const seconds = mix.play(cue, volume, local[i] ? { sink: meetSink(), gain: localGain } : null, plan);
        if (local[i]) void calibrate(mix, seconds);
      });
    },
    onFail(err) {
      console.error("[vanishcam] engine failed, falling back to the raw camera", err);
      relay.fail();
    },
  });

  const transformer = new TransformStream<VideoFrame, VideoFrame>({
    transform(frame, controller) {
      if (closed) return frame.close();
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
  watchPeerConnections();
  installHook(navigator.mediaDevices, {
    createPipeline: createEnginePipeline,
    createStream: (tracks) => new MediaStream(tracks),
    createAudioPipeline,
  });
} else {
  console.warn("[vanishcam] insertable streams unavailable, camera left untouched");
}
