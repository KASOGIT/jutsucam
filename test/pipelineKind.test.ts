import { describe, expect, it } from "vitest";
import { pipelineKind, type PipelineFeatures } from "../src/core/pipelineKind";

const chrome: PipelineFeatures = { trackProcessor: true, trackGenerator: true, videoFrame: true, videoFrameCallback: true, canvasCapture: true };
const firefox: PipelineFeatures = { ...chrome, trackProcessor: false, trackGenerator: false };

describe("pipelineKind", () => {
  it("uses insertable streams when both are there", () => {
    expect(pipelineKind(chrome)).toBe("insertable");
  });

  it("uses insertable streams even without the canvas features", () => {
    expect(pipelineKind({ trackProcessor: true, trackGenerator: true, videoFrame: false, videoFrameCallback: false, canvasCapture: false })).toBe("insertable");
  });

  it("falls back to the canvas pipeline in Firefox", () => {
    expect(pipelineKind(firefox)).toBe("canvas");
  });

  it.each(["trackProcessor", "trackGenerator"] as const)("falls back to the canvas when only %s is missing", (key) => {
    expect(pipelineKind({ ...chrome, [key]: false })).toBe("canvas");
  });

  it.each(["videoFrame", "videoFrameCallback", "canvasCapture"] as const)("has no pipeline without insertable streams and %s", (key) => {
    expect(pipelineKind({ ...firefox, [key]: false })).toBeNull();
  });

  it("has no pipeline when nothing is there", () => {
    expect(pipelineKind({ trackProcessor: false, trackGenerator: false, videoFrame: false, videoFrameCallback: false, canvasCapture: false })).toBeNull();
  });
});
