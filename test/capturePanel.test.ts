import { describe, expect, it } from "vitest";
import { initialPanel, panelReducer, shownPhoto, type PanelEvent, type PanelState } from "../src/core/capturePanel";

const play = (...events: PanelEvent[]): PanelState => events.reduce(panelReducer, initialPanel);

const NO_ENGINE = "Open a Meet, Discord or Teams call with the camera on.";
const NO_PLATE = "No empty-room photo yet: crow vanish needs one.";

describe("capturePanel", () => {
  it("starts idle with no plate and no message", () => {
    expect(initialPanel).toEqual({ phase: "idle", remaining: 0, hasPlate: false, usePicture: true, message: null });
  });

  it("warns when the engine has no plate", () => {
    expect(play({ type: "status", reply: { has: false } }).message).toEqual({ kind: "warn", text: NO_PLATE });
  });

  it("shows no message and keeps the preview when a plate exists", () => {
    const s = play({ type: "status", reply: { has: true, preview: "data:image/jpeg;base64,AA" } });
    expect(s).toMatchObject({ hasPlate: true, preview: "data:image/jpeg;base64,AA", message: null });
  });

  it("asks for a call when no engine answers", () => {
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
    expect(s).toEqual({ phase: "idle", remaining: 0, hasPlate: true, usePicture: true, preview: "data:x", message: { kind: "success", text: "Photo saved." } });
  });

  it("reports the engine's error and keeps the previous plate", () => {
    const s = play(
      { type: "status", reply: { has: true, preview: "data:old" } },
      { type: "start" }, { type: "tick" }, { type: "tick" }, { type: "tick" },
      { type: "captured", reply: { has: false, error: "camera off" } },
    );
    expect(s).toMatchObject({ phase: "idle", hasPlate: true, preview: "data:old", message: { kind: "error", text: "camera off" } });
  });

  it("asks for a call when no engine answers the capture", () => {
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

  describe("background picture", () => {
    const PIC = "data:image/jpeg;base64,PIC";

    it("keeps a picture stored earlier without a message", () => {
      expect(play({ type: "picture", dataUrl: PIC, chosen: false })).toMatchObject({ picture: PIC, message: null });
    });

    it("confirms a picture the user just chose", () => {
      expect(play({ type: "picture", dataUrl: PIC, chosen: true })).toMatchObject({ picture: PIC, message: { kind: "success", text: "Picture saved." } });
    });

    it("does not ask for a room photo while a picture stands in for it", () => {
      expect(play({ type: "picture", dataUrl: PIC, chosen: false }, { type: "status", reply: { has: false } }).message).toBeNull();
      expect(play({ type: "status", reply: { has: false } }, { type: "picture", dataUrl: PIC, chosen: false }).message).toBeNull();
    });

    it("asks for a room photo again once the picture is removed and no room was captured", () => {
      const withPicture = play({ type: "status", reply: { has: false } }, { type: "picture", dataUrl: PIC, chosen: false });
      expect(withPicture.message).toBeNull();
      const s = panelReducer(withPicture, { type: "picture", dataUrl: null, chosen: true });
      expect(s.picture).toBeUndefined();
      expect(s.message).toEqual({ kind: "warn", text: NO_PLATE });
    });

    it("goes back to the room photo once the picture is removed", () => {
      const s = play({ type: "status", reply: { has: true, preview: "data:room" } }, { type: "picture", dataUrl: PIC, chosen: false }, { type: "picture", dataUrl: null, chosen: true });
      expect(s).toMatchObject({ hasPlate: true, preview: "data:room", message: { kind: "success", text: "Picture removed." } });
      expect(s.picture).toBeUndefined();
    });

    it("leaves the message alone when no picture was stored", () => {
      expect(play({ type: "status", reply: null }, { type: "picture", dataUrl: null, chosen: false }).message).toEqual({ kind: "error", text: NO_ENGINE });
      expect(play({ type: "picture", dataUrl: null, chosen: false })).toEqual(initialPanel);
    });

    it("asks for a room photo when switched to the room with none captured, and stops once switched back", () => {
      const off = play({ type: "status", reply: { has: false } }, { type: "picture", dataUrl: PIC, chosen: false }, { type: "usePicture", on: false });
      expect(off).toMatchObject({ picture: PIC, usePicture: false, message: { kind: "warn", text: NO_PLATE } });
      expect(panelReducer(off, { type: "usePicture", on: true })).toMatchObject({ usePicture: true, message: null });
    });

    it("replaces a picture success message with the room-photo warning when switched to a missing room", () => {
      const saved = play({ type: "status", reply: { has: false } }, { type: "picture", dataUrl: PIC, chosen: true });
      expect(saved.message).toEqual({ kind: "success", text: "Picture saved." });
      expect(panelReducer(saved, { type: "usePicture", on: false }).message).toEqual({ kind: "warn", text: NO_PLATE });
    });

    it("switches to the captured room without a warning", () => {
      const s = play({ type: "status", reply: { has: true, preview: "data:room" } }, { type: "picture", dataUrl: PIC, chosen: false }, { type: "usePicture", on: false });
      expect(s).toMatchObject({ picture: PIC, usePicture: false, message: null });
    });

    it("warns about a missing room photo from the status while the picture is switched off", () => {
      expect(play({ type: "usePicture", on: false }, { type: "picture", dataUrl: PIC, chosen: false }, { type: "status", reply: { has: false } }).message).toEqual({ kind: "warn", text: NO_PLATE });
    });

    it("switches to a newly chosen picture", () => {
      const off = play({ type: "usePicture", on: false });
      expect(off.usePicture).toBe(false);
      expect(panelReducer(off, { type: "picture", dataUrl: PIC, chosen: true }).usePicture).toBe(true);
    });

    it("shows the photo in use: the picture when switched on, else the room", () => {
      const both = play({ type: "status", reply: { has: true, preview: "data:room" } }, { type: "picture", dataUrl: PIC, chosen: false });
      expect(shownPhoto(both)).toBe(PIC);
      expect(shownPhoto(panelReducer(both, { type: "usePicture", on: false }))).toBe("data:room");
      expect(shownPhoto(play({ type: "picture", dataUrl: PIC, chosen: false }, { type: "usePicture", on: false }))).toBeUndefined();
      expect(shownPhoto(play({ type: "status", reply: { has: true, preview: "data:room" } }))).toBe("data:room");
    });

    it("keeps an engine error when a stored picture is found", () => {
      expect(play({ type: "status", reply: null }, { type: "picture", dataUrl: PIC, chosen: false }).message).toEqual({ kind: "error", text: NO_ENGINE });
    });

    it("reports a refused picture and keeps the previous one", () => {
      const s = play({ type: "picture", dataUrl: PIC, chosen: false }, { type: "pictureError", text: "Not an image." });
      expect(s).toMatchObject({ picture: PIC, message: { kind: "error", text: "Not an image." } });
    });

    it("keeps the picture across a room capture", () => {
      const s = play({ type: "picture", dataUrl: PIC, chosen: false }, { type: "start" }, { type: "tick" }, { type: "tick" }, { type: "tick" }, { type: "captured", reply: { has: true, preview: "data:x" } });
      expect(s).toMatchObject({ picture: PIC, hasPlate: true, preview: "data:x" });
    });
  });
});
