// Which camera pipeline this browser can run. "insertable": Chrome's MediaStreamTrackProcessor and
// MediaStreamTrackGenerator on window. "canvas": the fallback for Firefox, which has neither.
export type PipelineKind = "insertable" | "canvas";

export type PipelineFeatures = {
  trackProcessor: boolean;
  trackGenerator: boolean;
  videoFrame: boolean;
  canvasCapture: boolean;
};

export function pipelineKind(f: PipelineFeatures): PipelineKind | null {
  if (f.trackProcessor && f.trackGenerator) return "insertable";
  if (f.videoFrame && f.canvasCapture) return "canvas";
  return null;
}
