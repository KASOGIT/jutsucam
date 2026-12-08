import { describe, expect, it, vi } from "vitest";
import { installHook, type HookDeps } from "../src/page/hook";

type FakeTrack = {
  kind: string;
  label: string;
  stopped: boolean;
  stop(): void;
  clone(): FakeTrack;
  getSettings(): MediaTrackSettings;
  getCapabilities(): MediaTrackCapabilities;
  getConstraints(): MediaTrackConstraints;
  applyConstraints(c?: MediaTrackConstraints): Promise<void>;
  applied?: MediaTrackConstraints;
  listeners: Record<string, (() => void)[]>;
  addEventListener(type: string, fn: () => void): void;
  dispatchEvent(e: { type: string }): boolean;
  fire(type: string): void;
};
const track = (kind: string, label = ""): FakeTrack => ({
  kind,
  label,
  stopped: false,
  stop() { this.stopped = true; },
  clone() { return track(this.kind, this.label); },
  getSettings: () => ({}),
  getCapabilities: () => ({}),
  getConstraints: () => ({}),
  async applyConstraints(c) { this.applied = c; },
  listeners: {},
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
  dispatchEvent(e) { this.fire(e.type); return true; },
  fire(type) { for (const fn of this.listeners[type] ?? []) fn(); },
});
const camera = () => {
  const t = track("video", "FaceTime HD Camera");
  t.getSettings = () => ({ deviceId: "cam-1", width: 1280, height: 720, frameRate: 30 });
  t.getCapabilities = () => ({ deviceId: "cam-1" });
  t.getConstraints = () => ({ width: 1280 });
  return t;
};
const stream = (tracks: FakeTrack[]) => ({ tracks, getTracks: () => tracks, getVideoTracks: () => tracks.filter((t) => t.kind === "video"), getAudioTracks: () => tracks.filter((t) => t.kind === "audio") });

type AudioMode = "none" | "ok" | "null" | "throw";

function setup(original: (c: MediaStreamConstraints) => Promise<unknown>, audio: AudioMode = "none") {
  const md = { getUserMedia: vi.fn(original) };
  const pipelines: { raw: FakeTrack; output: FakeTrack; close: ReturnType<typeof vi.fn> }[] = [];
  const mixes: { raw: FakeTrack; output: FakeTrack; close: ReturnType<typeof vi.fn> }[] = [];
  const deps = {
    createPipeline: (raw: FakeTrack) => {
      const p = { raw, output: track("video"), close: vi.fn() };
      pipelines.push(p);
      return p;
    },
    createStream: (tracks: FakeTrack[]) => stream(tracks),
    ...(audio === "none"
      ? {}
      : {
          createAudioPipeline: async (raw: FakeTrack) => {
            if (audio === "throw") throw new Error("no audio context");
            if (audio === "null") return null;
            const p = { raw, output: track("audio"), close: vi.fn() };
            mixes.push(p);
            return p;
          },
        }),
  } as unknown as HookDeps;
  const originalFn = md.getUserMedia;
  installHook(md as unknown as MediaDevices, deps);
  const gum = (c: MediaStreamConstraints) => (md as unknown as MediaDevices).getUserMedia(c) as unknown as Promise<ReturnType<typeof stream>>;
  return { md, originalFn, pipelines, mixes, gum };
}

describe("getUserMedia hook", () => {
  it("passes audio-only requests through untouched", async () => {
    const original = stream([track("audio")]);
    const { gum, pipelines, originalFn } = setup(async () => original);
    expect(await gum({ audio: true })).toBe(original);
    expect(await gum({ audio: true, video: false })).toBe(original);
    expect(pipelines).toHaveLength(0);
    expect(originalFn).toHaveBeenCalledWith({ audio: true });
  });

  it("rethrows the original rejection", async () => {
    const err = new DOMException("denied", "NotAllowedError");
    const { gum } = setup(async () => { throw err; });
    await expect(gum({ video: true })).rejects.toBe(err);
  });

  it("returns the processed video track with the original audio", async () => {
    const raw = track("video");
    const audio = track("audio");
    const { gum, pipelines } = setup(async () => stream([raw, audio]));
    const out = await gum({ video: true, audio: true });
    expect(pipelines).toHaveLength(1);
    expect(pipelines[0].raw).toBe(raw);
    expect(out.getTracks()).toEqual([pipelines[0].output, audio]);
  });

  it("stops the real camera track when the output track is stopped", async () => {
    const raw = track("video");
    const { gum, pipelines } = setup(async () => stream([raw]));
    const out = await gum({ video: true });
    expect(pipelines).toHaveLength(1);
    out.getTracks()[0].stop();
    expect(raw.stopped).toBe(true);
    expect(pipelines[0].output.stopped).toBe(true);
    expect(pipelines[0].close).toHaveBeenCalled();
  });

  it("leaves one pipeline after two calls", async () => {
    const raws = [track("video"), track("video")];
    let i = 0;
    const { gum, pipelines } = setup(async () => stream([raws[i++]]));
    await gum({ video: true });
    await gum({ video: true });
    expect(pipelines).toHaveLength(2);
    expect(pipelines[0].close).toHaveBeenCalled();
    expect(raws[0].stopped).toBe(true);
    expect(pipelines[1].close).not.toHaveBeenCalled();
    expect(raws[1].stopped).toBe(false);
  });

  it("passes video constraints to the original unchanged", async () => {
    const { gum, originalFn } = setup(async () => stream([track("video")]));
    const constraints = { video: { width: 1280, deviceId: "cam-1" }, audio: true };
    await gum(constraints);
    expect(originalFn).toHaveBeenCalledWith(constraints);
  });

  it("stopping a replaced output leaves the new pipeline running", async () => {
    const raws = [track("video"), track("video")];
    let i = 0;
    const { gum, pipelines } = setup(async () => stream([raws[i++]]));
    const first = await gum({ video: true });
    await gum({ video: true });
    first.getTracks()[0].stop();
    expect(pipelines[1].close).not.toHaveBeenCalled();
    expect(raws[1].stopped).toBe(false);
  });

  it("reports the real camera's label, settings, capabilities and constraints", async () => {
    const raw = camera();
    const { gum } = setup(async () => stream([raw]));
    const out = (await gum({ video: true })).getTracks()[0];
    expect(out.label).toBe("FaceTime HD Camera");
    expect(out.getSettings()).toEqual({ deviceId: "cam-1", width: 1280, height: 720, frameRate: 30 });
    expect(out.getCapabilities()).toEqual({ deviceId: "cam-1" });
    expect(out.getConstraints()).toEqual({ width: 1280 });
  });

  it("applies constraints to the real camera", async () => {
    const raw = camera();
    const { gum } = setup(async () => stream([raw]));
    const out = (await gum({ video: true })).getTracks()[0];
    await out.applyConstraints({ width: 640 });
    expect(raw.applied).toEqual({ width: 640 });
  });

  it("stops the real camera only when the output and all its clones are stopped", async () => {
    const raw = track("video");
    const { gum } = setup(async () => stream([raw]));
    const out = (await gum({ video: true })).getTracks()[0];
    const copy = out.clone();
    const copyOfCopy = copy.clone();
    out.stop();
    copy.stop();
    expect(raw.stopped).toBe(false);
    copyOfCopy.stop();
    expect(raw.stopped).toBe(true);
  });

  it("does not count a clone stopped twice", async () => {
    const raw = track("video");
    const { gum } = setup(async () => stream([raw]));
    const out = (await gum({ video: true })).getTracks()[0];
    const copy = out.clone();
    copy.stop();
    copy.stop();
    expect(raw.stopped).toBe(false);
    out.stop();
    expect(raw.stopped).toBe(true);
  });
});

describe("getUserMedia hook, microphone mix", () => {
  const mic = () => {
    const t = track("audio", "MacBook Pro Microphone");
    t.getSettings = () => ({ deviceId: "mic-1", echoCancellation: true });
    return t;
  };

  it("swaps the mic of an audio-only request for the mix output", async () => {
    const raw = mic();
    const { gum, mixes, pipelines } = setup(async () => stream([raw]), "ok");
    const out = await gum({ audio: true });
    expect(mixes).toHaveLength(1);
    expect(mixes[0].raw).toBe(raw);
    expect(out.getTracks()).toEqual([mixes[0].output]);
    expect(pipelines).toHaveLength(0);
  });

  it("swaps both tracks of a video and audio request, video first", async () => {
    const cam = track("video");
    const raw = mic();
    const { gum, mixes, pipelines } = setup(async () => stream([cam, raw]), "ok");
    const out = await gum({ video: true, audio: true });
    expect(out.getTracks()).toEqual([pipelines[0].output, mixes[0].output]);
  });

  it("leaves a video-only request without a mix", async () => {
    const { gum, mixes } = setup(async () => stream([track("video")]), "ok");
    await gum({ video: true });
    expect(mixes).toHaveLength(0);
  });

  it("keeps the raw mic when the mix cannot start", async () => {
    for (const mode of ["null", "throw"] as const) {
      const raw = mic();
      const { gum } = setup(async () => stream([raw]), mode);
      const out = await gum({ audio: true });
      expect(out.getTracks()).toEqual([raw]);
      expect(raw.stopped).toBe(false);
    }
  });

  it("keeps the processed camera when the mix cannot start", async () => {
    const raw = mic();
    const { gum, pipelines } = setup(async () => stream([track("video"), raw]), "throw");
    const out = await gum({ video: true, audio: true });
    expect(out.getTracks()).toEqual([pipelines[0].output, raw]);
  });

  it("reports the real mic's label and settings and applies constraints to it", async () => {
    const raw = mic();
    const { gum } = setup(async () => stream([raw]), "ok");
    const out = (await gum({ audio: true })).getTracks()[0];
    expect(out.label).toBe("MacBook Pro Microphone");
    expect(out.getSettings()).toEqual({ deviceId: "mic-1", echoCancellation: true });
    await out.applyConstraints({ echoCancellation: false });
    expect(raw.applied).toEqual({ echoCancellation: false });
  });

  it("stops the real mic and closes the mix only when the output and its clones are stopped", async () => {
    const raw = mic();
    const { gum, mixes } = setup(async () => stream([raw]), "ok");
    const out = (await gum({ audio: true })).getTracks()[0];
    const copy = out.clone();
    out.stop();
    expect(raw.stopped).toBe(false);
    copy.stop();
    expect(raw.stopped).toBe(true);
    expect(mixes[0].close).toHaveBeenCalled();
  });

  it("keeps the camera and the mic independent", async () => {
    const cam = track("video");
    const raw = mic();
    const { gum, mixes, pipelines } = setup(async () => stream([cam, raw]), "ok");
    const [video, audio] = (await gum({ video: true, audio: true })).getTracks();
    video.stop();
    expect(cam.stopped).toBe(true);
    expect(raw.stopped).toBe(false);
    expect(mixes[0].close).not.toHaveBeenCalled();
    audio.stop();
    expect(raw.stopped).toBe(true);
    expect(pipelines[0].close).toHaveBeenCalled();
  });

  // Meet holds two mic streams at once (one with browser processing, one raw for its own pipeline).
  it("keeps every audio request's mix running until its own output stops", async () => {
    const mics = [mic(), mic()];
    let i = 0;
    const cam = track("video");
    const { gum, mixes, pipelines } = setup(async (c) => stream(c.video ? [cam] : [mics[i++]]), "ok");
    const first = (await gum({ audio: true })).getTracks()[0];
    await gum({ video: true });
    const second = (await gum({ audio: true })).getTracks()[0];
    expect(mixes).toHaveLength(2);
    expect(mixes[0].close).not.toHaveBeenCalled();
    expect(mics[0].stopped).toBe(false);
    first.stop();
    expect(mixes[0].close).toHaveBeenCalled();
    expect(mics[0].stopped).toBe(true);
    expect(mixes[1].close).not.toHaveBeenCalled();
    second.stop();
    expect(mics[1].stopped).toBe(true);
    expect(pipelines[0].close).not.toHaveBeenCalled();
    expect(cam.stopped).toBe(false);
  });

  it("keeps both mixes when two audio requests overlap", async () => {
    const mics = [mic(), mic()];
    let i = 0;
    const { gum, mixes } = setup(async () => stream([mics[i++]]), "ok");
    await Promise.all([gum({ audio: true }), gum({ audio: true })]);
    expect(mixes).toHaveLength(2);
    expect(mixes.map((m) => m.close.mock.calls.length)).toEqual([0, 0]);
    expect(mics.map((m) => m.stopped)).toEqual([false, false]);
  });

  it("ends the output and closes the mix when the real mic ends", async () => {
    const raw = mic();
    const { gum, mixes } = setup(async () => stream([raw]), "ok");
    const out = (await gum({ audio: true })).getTracks()[0];
    let ended = 0;
    out.addEventListener("ended", () => ended++);
    raw.fire("ended");
    expect(ended).toBe(1);
    expect(out.stopped).toBe(true);
    expect(mixes[0].close).toHaveBeenCalled();
  });

  it("closes only the mix whose real mic ended", async () => {
    const mics = [mic(), mic()];
    let i = 0;
    const { gum, mixes } = setup(async () => stream([mics[i++]]), "ok");
    await gum({ audio: true });
    await gum({ audio: true });
    mics[0].fire("ended");
    expect(mixes.map((m) => m.close.mock.calls.length > 0)).toEqual([true, false]);
    expect(mics[1].stopped).toBe(false);
  });
});
