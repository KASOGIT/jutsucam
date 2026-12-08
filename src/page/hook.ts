export type Pipeline = { output: MediaStreamTrack; close(): void };
export type HookDeps = {
  createPipeline(raw: MediaStreamTrack): Pipeline;
  createStream(tracks: MediaStreamTrack[]): MediaStream;
};

export function installHook(mediaDevices: MediaDevices, deps: HookDeps): void {
  const original = mediaDevices.getUserMedia.bind(mediaDevices);
  let active: { raw: MediaStreamTrack; pipeline: Pipeline } | null = null;

  const shutdown = () => {
    if (!active) return;
    active.pipeline.close();
    active.raw.stop();
    active = null;
  };

  mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
    const stream = await original(constraints);
    if (!constraints?.video) return stream;
    const [raw] = stream.getVideoTracks();
    shutdown();
    const pipeline = deps.createPipeline(raw);
    const current = { raw, pipeline };
    active = current;
    const stopOutput = pipeline.output.stop.bind(pipeline.output);
    pipeline.output.stop = () => {
      stopOutput();
      if (active === current) shutdown();
    };
    return deps.createStream([pipeline.output, ...stream.getAudioTracks()]);
  };
}
