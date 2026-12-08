export type Pipeline = { output: MediaStreamTrack; close(): void };
export type HookDeps = {
  createPipeline(raw: MediaStreamTrack): Pipeline;
  createStream(tracks: MediaStreamTrack[]): MediaStream;
};

export function installHook(_mediaDevices: MediaDevices, _deps: HookDeps): void {}
