import { describe, expect, it } from "vitest";
import { initialPanel, panelReducer, type PanelEvent, type PanelState } from "../src/core/capturePanel";

const play = (...events: PanelEvent[]): PanelState => events.reduce(panelReducer, initialPanel);

const NO_ENGINE = "Open a Meet call with the camera on.";
const NO_PLATE = "No plate yet: the seal does nothing until you capture the empty room.";

describe("capturePanel", () => {
  it("starts idle with no plate and no message", () => {
    expect(initialPanel).toEqual({ phase: "idle", remaining: 0, hasPlate: false, message: null });
  });

  it("warns when the engine has no plate", () => {
    expect(play({ type: "status", reply: { has: false } }).message).toEqual({ kind: "warn", text: NO_PLATE });
  });

  it("shows no message and keeps the preview when a plate exists", () => {
    const s = play({ type: "status", reply: { has: true, preview: "data:image/jpeg;base64,AA" } });
    expect(s).toMatchObject({ hasPlate: true, preview: "data:image/jpeg;base64,AA", message: null });
  });

  it("asks for a Meet call when no engine answers", () => {
    expect(play({ type: "status", reply: null }).message).toEqual({ kind: "error", text: NO_ENGINE });
  });

  it("counts down from 3 and captures at 0", () => {
    expect(play({ type: "start" })).toMatchObject({ phase: "counting", remaining: 3, message: null });
    expect(play({ type: "start" }, { type: "tick" }, { type: "tick" })).toMatchObject({ phase: "counting", remaining: 1 });
    expect(play({ type: "start" }, { type: "tick" }, { type: "tick" }, { type: "tick" })).toMatchObject({ phase: "capturing", remaining: 0 });
  });

  it("ignores a second start while counting or capturing", () => {
    expect(play({ type: "start" }, { type: "tick" }, { type: "start" }).remaining).toBe(2);
    expect(play({ type: "start" }, { type: "tick" }, { type: "tick" }, { type: "tick" }, { type: "start" }).phase).toBe("capturing");
  });

  it("ignores ticks when idle", () => {
    expect(play({ type: "tick" })).toEqual(initialPanel);
  });

  it("saves the plate and shows its preview on success", () => {
    const s = play({ type: "status", reply: { has: true, preview: "data:old" } }, { type: "start" }, { type: "tick" }, { type: "tick" }, { type: "tick" }, { type: "captured", reply: { has: true, preview: "data:x" } });
    expect(s).toEqual({ phase: "idle", remaining: 0, hasPlate: true, preview: "data:x", message: { kind: "success", text: "Plate saved." } });
  });

  it("reports the engine's error and keeps the previous plate", () => {
    const s = play(
      { type: "status", reply: { has: true, preview: "data:old" } },
      { type: "start" }, { type: "tick" }, { type: "tick" }, { type: "tick" },
      { type: "captured", reply: { has: false, error: "camera off" } },
    );
    expect(s).toMatchObject({ phase: "idle", hasPlate: true, preview: "data:old", message: { kind: "error", text: "camera off" } });
  });

  it("asks for a Meet call when no engine answers the capture", () => {
    const s = play({ type: "start" }, { type: "tick" }, { type: "tick" }, { type: "tick" }, { type: "captured", reply: null });
    expect(s).toMatchObject({ phase: "idle", message: { kind: "error", text: NO_ENGINE } });
  });

  it("clears an earlier message when a plate status arrives", () => {
    expect(play({ type: "status", reply: null }, { type: "status", reply: { has: true, preview: "data:p" } }).message).toBeNull();
  });

  it("shows a status error instead of the no-plate warning", () => {
    expect(play({ type: "status", reply: { has: false, error: "storage unavailable" } }).message).toEqual({
      kind: "error",
      text: "storage unavailable",
    });
  });
});
