import { SOUND_WINDOW_S, type SoundCue, type SoundEvent } from "../core/crowSound";
import type { Pipeline } from "./hook";
import { log } from "./log";

const RESUME_TIMEOUT_MS = 300;
// Playback level of the user's sound files, tuned by ear in a call.
const FILE_GAIN: Record<SoundCue, number> = { vanish: 0.5, reappear: 1, clones: 1, clonesPop: 1, blade: 1, bladeEnd: 1, substitution: 1, substitutionEnd: 1, fireballCharge: 1, fireball: 1, fireballEnd: 1, hologram: 1, hologramEnd: 1, dustCubeCharge: 1, dustCube: 1, dustCubeEnd: 1 };

// play takes the synthesized plan from the caller, so every mix plays the same one, and returns the cue's
// length in seconds; effectLevel is the RMS of the effect bus over the last ~43 ms, 0 to 1.
export type MicMix = Pipeline & {
  play(cue: SoundCue, volume: number, local: { sink: string; gain: number } | null, plan: SoundEvent[]): number;
  load(cue: SoundCue, bytes: ArrayBuffer): void;
  effectLevel(): number;
};

// Mic -> destination, plus the crow sounds -> destination. A context that is not running would
// send silence, so the caller gets null and keeps the raw mic.
export async function createMicMix(raw: MediaStreamTrack): Promise<MicMix | null> {
  const ctx = new AudioContext();
  let dest: MediaStreamAudioDestinationNode;
  let fx: GainNode;
  let noise: AudioBuffer;
  let meter: AnalyserNode;
  try {
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, RESUME_TIMEOUT_MS))]);
    if (ctx.state !== "running") {
      log.warn(`audio context ${ctx.state}, sending the raw mic`);
      void ctx.close();
      return null;
    }
    dest = ctx.createMediaStreamDestination();
    ctx.createMediaStreamSource(new MediaStream([raw])).connect(dest);
    fx = ctx.createGain();
    fx.connect(dest);
    noise = noiseBuffer(ctx);
    meter = ctx.createAnalyser();
    meter.fftSize = 2048;
    fx.connect(meter);
  } catch (err) {
    void ctx.close();
    throw err;
  }
  // A context that stops later (OS audio session, device change) would mute the call: restart it.
  ctx.onstatechange = () => {
    if (ctx.state === "running" || ctx.state === "closed") return;
    log.warn(`audio context ${ctx.state}, resuming`);
    ctx.resume().catch((err) => log.warn("audio context did not resume", err));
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
        (err) => ctx.state !== "closed" && log.warn(`sounds/${cue}.mp3 could not be decoded`, err),
      );
    },
    effectLevel() {
      const samples = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += v * v;
      return Math.sqrt(sum / samples.length);
    },
    play(cue, volume, local, plan) {
      const start = ctx.currentTime + 0.02;
      const out = ctx.createGain();
      out.gain.value = volume;
      out.connect(fx);
      if (local) {
        // Follows the speaker picked in Meet, so a headset gets the sound rather than the laptop speakers.
        const sinkCtx = ctx as AudioContext & { sinkId?: string; setSinkId?(id: string): Promise<void> };
        if (sinkCtx.setSinkId && sinkCtx.sinkId !== local.sink) sinkCtx.setSinkId(local.sink).catch((err) => log.warn("local sound output not switched", err));
        const match = ctx.createGain();
        match.gain.value = local.gain;
        out.connect(match).connect(ctx.destination);
      }
      const file = files[cue];
      if (file) {
        const src = ctx.createBufferSource();
        src.buffer = file;
        const level = ctx.createGain();
        level.gain.value = FILE_GAIN[cue];
        src.connect(level).connect(out);
        src.start(start);
        return file.duration;
      }
      for (const e of plan) VOICES[e.kind](ctx, out, noise, e, start + e.at);
      return SOUND_WINDOW_S[cue];
    },
    close() {
      void ctx.close();
    },
  };
}

type Voice = (ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) => void;

// Something charging and growing: a rush of band-passed noise whose band climbs from 2 x to 8 x pitch, over a
// soft sine climbing from pitch to 2 x pitch, both swelling to the end with a short release.
function charge(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const end = at + e.duration;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(e.gain, end - 0.04);
  env.gain.linearRampToValueAtTime(0.0001, end);
  env.connect(out);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 3;
  band.frequency.setValueAtTime(e.pitch * 2, at);
  band.frequency.exponentialRampToValueAtTime(e.pitch * 8, end);
  band.connect(env);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  src.connect(band);
  src.start(at);
  src.stop(end);
  const tone = ctx.createOscillator();
  tone.frequency.setValueAtTime(e.pitch, at);
  tone.frequency.exponentialRampToValueAtTime(e.pitch * 2, end);
  const toneLevel = ctx.createGain();
  toneLevel.gain.value = 0.25;
  tone.connect(toneLevel).connect(env);
  tone.start(at);
  tone.stop(end);
}

// A flash bang: a bright high-passed flash for the first 120 ms, over broadband noise whose low-pass closes from
// bright to dull and a thump falling from 120 to 40 Hz.
function bang(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const end = at + e.duration;
  const env = envelope(ctx, out, at, e, 0.003);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.setValueAtTime(9000, at);
  low.frequency.exponentialRampToValueAtTime(400, end);
  low.connect(env);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.connect(low);
  src.start(at, Math.random() * (1 - e.duration));
  src.stop(end);
  const thump = ctx.createOscillator();
  thump.frequency.setValueAtTime(120, at);
  thump.frequency.exponentialRampToValueAtTime(40, end);
  thump.connect(env);
  thump.start(at);
  thump.stop(end);
  const flash = envelope(ctx, out, at, { ...e, duration: 0.12, gain: e.gain * 0.6 }, 0.002);
  const high = ctx.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 4000;
  high.connect(flash);
  const spark = ctx.createBufferSource();
  spark.buffer = noise;
  spark.connect(high);
  spark.start(at, Math.random() * 0.8);
  spark.stop(at + 0.12);
}

// A glass piece: a ringing ping at pitch with an inharmonic partial at 2.76 x.
function glass(ctx: AudioContext, out: AudioNode, _noise: AudioBuffer, e: SoundEvent, at: number) {
  const env = envelope(ctx, out, at, e, 0.002);
  for (const [ratio, level] of [[1, 1], [2.76, 0.4]]) {
    const osc = ctx.createOscillator();
    osc.frequency.value = e.pitch * ratio;
    const g = ctx.createGain();
    g.gain.value = level;
    osc.connect(g).connect(env);
    osc.start(at);
    osc.stop(at + e.duration);
  }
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

// A wing beat, or dust hissing: a low-passed noise whoosh.
function flap(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const env = envelope(ctx, out, at, e, 0.04);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.value = 900;
  low.connect(env);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  // The noise buffer lasts 1 s: a longer whoosh (the dust hiss) loops it.
  src.loop = true;
  src.connect(low);
  src.start(at, Math.random() * Math.max(0, 1 - e.duration));
  src.stop(at + e.duration);
}

// Wood hitting the floor: a band-passed noise click over a low thump, both gone in about 80 ms.
function knock(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const env = envelope(ctx, out, at, e, 0.002);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 800;
  band.Q.value = 4;
  band.connect(env);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.connect(band);
  src.start(at, Math.random() * (1 - e.duration));
  src.stop(at + e.duration);
  const thump = ctx.createOscillator();
  thump.frequency.setValueAtTime(180, at);
  thump.frequency.exponentialRampToValueAtTime(90, at + e.duration);
  thump.connect(env);
  thump.start(at);
  thump.stop(at + e.duration);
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

// Fire gathering: low-passed noise whose cutoff and level rise through the event, then a short release.
function rumble(ctx: AudioContext, out: AudioNode, noise: AudioBuffer, e: SoundEvent, at: number) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.linearRampToValueAtTime(e.gain, at + e.duration * 0.9);
  env.gain.linearRampToValueAtTime(0.0001, at + e.duration);
  env.connect(out);
  const low = ctx.createBiquadFilter();
  low.type = "lowpass";
  low.frequency.setValueAtTime(200, at);
  low.frequency.exponentialRampToValueAtTime(800, at + e.duration);
  low.connect(env);
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  src.connect(low);
  src.start(at);
  src.stop(at + e.duration);
}

const VOICES: Record<SoundEvent["kind"], Voice> = { caw, flap, crackle, knock, rumble, charge, bang, glass };
