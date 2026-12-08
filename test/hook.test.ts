import { describe, expect, it, vi } from "vitest";
import { installHook, type HookDeps } from "../src/page/hook";

type FakeTrack = { kind: string; stopped: boolean; stop(): void };
const track = (kind: string): FakeTrack => ({ kind, stopped: false, stop() { this.stopped = true; } });
const stream = (tracks: FakeTrack[]) => ({ tracks, getTracks: () => tracks, getVideoTracks: () => tracks.filter((t) => t.kind === "video"), getAudioTracks: () => tracks.filter((t) => t.kind === "audio") });

function setup(original: (c: MediaStreamConstraints) => Promise<unknown>) {
  const md = { getUserMedia: vi.fn(original) };
  const pipelines: { raw: FakeTrack; output: FakeTrack; close: ReturnType<typeof vi.fn> }[] = [];
  const deps = {
    createPipeline: (raw: FakeTrack) => {
      const p = { raw, output: track("video"), close: vi.fn() };
      pipelines.push(p);
      return p;
    },
    createStream: (tracks: FakeTrack[]) => stream(tracks),
  } as unknown as HookDeps;
  const originalFn = md.getUserMedia;
  installHook(md as unknown as MediaDevices, deps);
  const gum = (c: MediaStreamConstraints) => (md as unknown as MediaDevices).getUserMedia(c) as unknown as Promise<ReturnType<typeof stream>>;
  return { md, originalFn, pipelines, gum };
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
});
