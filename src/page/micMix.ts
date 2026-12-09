import { crowSoundPlan, type SoundCue, type SoundEvent } from "../core/crowSound";
import type { Pipeline } from "./hook";

const RESUME_TIMEOUT_MS = 300;
// Playback level of the user's sound files, tuned by ear in a call.
const FILE_GAIN: Record<SoundCue, number> = { vanish: 0.5, reappear: 1, clones: 1, clonesPop: 1, blade: 1, bladeEnd: 1 };

export type MicMix = Pipeline & { play(cue: SoundCue, volume: number, localSink: string | null): void; load(cue: SoundCue, bytes: ArrayBuffer): void };

// Mic -> destination, plus the crow sounds -> destination. A context that is not running would
// send silence, so the caller gets null and keeps the raw mic.
export async function createMicMix(raw: MediaStreamTrack): Promise<MicMix | null> {
  const ctx = new AudioContext();
  let dest: MediaStreamAudioDestinationNode;
  let fx: GainNode;
  let noise: AudioBuffer;
  try {
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, RESUME_TIMEOUT_MS))]);
    if (ctx.state !== "running") {
      console.warn(`[vanishcam] audio context ${ctx.state}, sending the raw mic`);
      void ctx.close();
      return null;
    }
    dest = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(new MediaStream([raw])).connect(dest);
    fx = ctx.createGain();
    fx.connect(dest);
    noise = noiseBuffer(ctx);
  } catch (err) {
    void ctx.close();
    throw err;
  }
  // A context that stops later (OS audio session, device change) would mute the call: restart it.
  ctx.onstatechange = () => {
    if (ctx.state === "running" || ctx.state === "closed") return;
    console.warn(`[vanishcam] audio context ${ctx.state}, resuming`);
    ctx.resume().catch((err) => console.warn("[vanishcam] audio context did not resume", err));
  };

  const files: Partial<Record<SoundCue, AudioBuffer>> = {};
  const loaded = new Map<SoundCue, ArrayBuffer>();

  return {
    output: dest.stream.getAudioTracks()[0],
    load(cue, bytes) {
      // Every engine connection resends the files: decode each one once per mix.
      if (loaded.get(cue)?.byteLength === bytes.byteLength) return;
      loaded.set(cue, bytes);
      // decodeAudioData detaches its input: decode a copy so every mix can use the same bytes.
      ctx.decodeAudioData(bytes.slice(0)).then(
        (buffer) => (files[cue] = buffer),
        (err) => ctx.state !== "closed" && console.warn(`[vanishcam] sounds/${cue}.mp3 could not be decoded`, err),
      );
    },
    play(cue, volume, localSink) {
      const start = ctx.currentTime + 0.02;
      const out = ctx.createGain();
      out.gain.value = volume;
      out.connect(fx);
      if (localSink !== null) {
        // Follows the speaker picked in Meet, so a headset gets the sound rather than the laptop speakers.
        const sinkCtx = ctx as AudioContext & { sinkId?: string; setSinkId?(id: string): Promise<void> };
        if (sinkCtx.setSinkId && sinkCtx.sinkId !== localSink) sinkCtx.setSinkId(localSink).catch((err) => console.warn("[vanishcam] local sound output not switched", err));
        out.connect(ctx.destination);
      }
      const file = files[cue];
      if (file) {
        const src = ctx.createBufferSource();
        src.buffer = file;
        const level = ctx.createGain();
        level.gain.value = FILE_GAIN[cue];
        src.connect(level).connect(out);
        src.start(start);
        return;
      }
      for (const e of crowSoundPlan(cue, Math.random)) (e.kind === "caw" ? caw : e.kind === "crackle" ? crackle : flap)(ctx, out, noise, e, start + e.at);
    },
    close() {
      void ctx.close();
    },
  };
}

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function envelope(ctx: AudioContext, out: AudioNode, at: number, e: SoundEvent, attack: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(e.gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + e.duration);
  g.connect(out);
  return g;
}

// A harsh, falling "kaaw": a sawtooth sweeping down with a band of noise, through a resonant band-pass.
function caw(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const env = envelope(ctx, out, at, e, 0.03);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 2;
  band.frequency.setValueAtTime(e.pitch * 2, at);
  band.frequency.exponentialRampToValueAtTime(e.pitch * 1.4, at + e.duration);
  band.connect(env);
  const osc = ctx.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(e.pitch, at);
  osc.frequency.exponentialRampToValueAtTime(e.pitch * 0.75, at + e.duration);
  osc.connect(band);
  osc.start(at);
  osc.stop(at + e.duration);
  const hiss = ctx.createBufferSource();
  hiss.buffer = noise;
  const hissGain = ctx.createGain();
  hissGain.gain.value = 0.4;
  hiss.connect(hissGain).connect(band);
  hiss.start(at, Math.random() * 0.5);
  hiss.stop(at + e.duration);
}

// A wing beat: a short low-passed noise whoosh.
function flap(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const env = envelope(ctx, out, at, e, 0.04);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 900;
  low.connect(env);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.connect(low);
  src.start(at, Math.random() * (1 - e.duration));
  src.stop(at + e.duration);
}

// An electric snap: high-passed noise with a near-instant attack.
function crackle(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const env = envelope(ctx, out, at, e, 0.002);
  const high = ctx.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 2500;
  high.connect(env);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.connect(high);
  src.start(at, Math.random() * (1 - e.duration));
  src.stop(at + e.duration);
}
