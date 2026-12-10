// Which camera pipeline this browser can run. "insertable": Chrome's MediaStreamTrackProcessor and
// MediaStreamTrackGenerator on window. "canvas": the fallback for Firefox, which has neither.
export type PipelineKind = "insertable" | "canvas";

export type PipelineFeatures = {
  trackProcessor: boolean;
  trackGenerator: boolean;
  videoFrame: boolean;
  videoFrameCallback: boolean;
  canvasCapture: boolean;
};

export function pipelineKind(features: PipelineFeatures): PipelineKind | null {
  return null;
}
