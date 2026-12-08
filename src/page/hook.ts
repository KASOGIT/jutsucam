export type Pipeline = { output: MediaStreamTrack; close(): void };
export type HookDeps = {
  createPipeline(raw: MediaStreamTrack): Pipeline;
  createStream(tracks: MediaStreamTrack[]): MediaStream;
  // Resolves null when the mix cannot start: the raw mic is then returned.
  createAudioPipeline?(raw: MediaStreamTrack): Promise<Pipeline | null>;
};

type Active = { raw: MediaStreamTrack; pipeline: Pipeline };

export function installHook(mediaDevices: MediaDevices, deps: HookDeps): void {
  const original = mediaDevices.getUserMedia.bind(mediaDevices);
  let active: Active | null = null;

  const shutdown = () => {
    if (!active) return;
    active.pipeline.close();
    active.raw.stop();
    active = null;
  };

  // The output stands in for the real camera: Meet reads its label and settings and adapts it with
  // applyConstraints. The camera stops once the output and every clone of it are stopped.
  const disguise = (output: MediaStreamTrack, current: Active) => {
    const { raw } = current;
    let live = 0;
    const wrap = (track: MediaStreamTrack): MediaStreamTrack => {
      live++;
      let stopped = false;
      const stop = track.stop.bind(track);
      const clone = track.clone.bind(track);
      Object.defineProperty(track, "label", { value: raw.label });
      track.getSettings = () => raw.getSettings();
      track.getCapabilities = () => raw.getCapabilities();
      track.getConstraints = () => raw.getConstraints();
      track.applyConstraints = (c) => raw.applyConstraints(c);
      track.clone = () => wrap(clone());
      track.stop = () => {
        stop();
        if (stopped) return;
        stopped = true;
        live--;
        if (live === 0 && active === current) shutdown();
      };
      return track;
    };
    return wrap(output);
  };

  mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
    const stream = await original(constraints);
    if (!constraints?.video) return stream;
    const [raw] = stream.getVideoTracks();
    shutdown();
    const pipeline = deps.createPipeline(raw);
    const current = { raw, pipeline };
    active = current;
    return deps.createStream([disguise(pipeline.output, current), ...stream.getAudioTracks()]);
  };
}
