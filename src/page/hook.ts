export type Pipeline = { output: MediaStreamTrack; close(): void };
export type HookDeps = {
  createPipeline(raw: MediaStreamTrack): Pipeline;
  createStream(tracks: MediaStreamTrack[]): MediaStream;
  // Resolves null when the mix cannot start: the raw mic is then returned.
  createAudioPipeline?(raw: MediaStreamTrack): Promise<Pipeline | null>;
};

// Every output track handed to the page, clones included.
export const disguised = new WeakSet<MediaStreamTrack>();

type Active = { raw: MediaStreamTrack; pipeline: Pipeline };
type Slot = { active: Active | null };

const shutdown = (slot: Slot) => {
  if (!slot.active) return;
  slot.active.pipeline.close();
  slot.active.raw.stop();
  slot.active = null;
};

// The output stands in for the real device: Meet reads its label and settings and adapts it with
// applyConstraints. The device stops once the output and every clone of it are stopped, and when
// the device itself ends (unplugged, revoked) the output ends too so Meet can pick another one.
function disguise(output: MediaStreamTrack, slot: Slot, current: Active): MediaStreamTrack {
  const { raw } = current;
  let live = 0;
  const wrapped: MediaStreamTrack[] = [];
  raw.addEventListener("ended", () => {
    for (const track of wrapped) {
      track.stop();
      track.dispatchEvent(new Event("ended"));
    }
    if (slot.active === current) shutdown(slot);
  });
  const wrap = (track: MediaStreamTrack): MediaStreamTrack => {
    live++;
    wrapped.push(track);
    disguised.add(track);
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
      if (live === 0 && slot.active === current) shutdown(slot);
    };
    return track;
  };
  return wrap(output);
}

export function installHook(mediaDevices: MediaDevices, deps: HookDeps): void {
  const original = mediaDevices.getUserMedia.bind(mediaDevices);
  const video: Slot = { active: null };

  // Unlike the camera, every mic request gets its own mix: Meet holds two mic streams at once (one
  // with browser processing, one raw for its own pipeline) and sends the call from either.
  const swapAudio = async (raw: MediaStreamTrack): Promise<MediaStreamTrack> => {
    const pipeline = await deps.createAudioPipeline!(raw).catch((err: unknown) => {
      console.warn("[vanishcam] mic mix failed, sending the raw mic", err);
      return null;
    });
    if (!pipeline) return raw;
    const current = { raw, pipeline };
    const slot: Slot = { active: current };
    return disguise(pipeline.output, slot, current);
  };

  mediaDevices.getUserMedia = async (constraints?: MediaStreamConstraints) => {
    const stream = await original(constraints);
    const mixAudio = Boolean(constraints?.audio && deps.createAudioPipeline);
    if (!constraints?.video && !mixAudio) return stream;
    const tracks: MediaStreamTrack[] = [];
    if (constraints?.video) {
      const [raw] = stream.getVideoTracks();
      shutdown(video);
      const pipeline = deps.createPipeline(raw);
      const current = { raw, pipeline };
      video.active = current;
      tracks.push(disguise(pipeline.output, video, current));
    }
    const [mic, ...otherAudio] = stream.getAudioTracks();
    if (mic) tracks.push(mixAudio ? await swapAudio(mic) : mic, ...otherAudio);
    return deps.createStream(tracks);
  };
}
