import { describe, expect, it } from "vitest";
import { readSettings } from "../src/core/settings";

describe("readSettings", () => {
  it("defaults to the debug overlay off when nothing is stored", () => {
    expect(readSettings(undefined)).toEqual({ debugOverlay: false });
    expect(readSettings({})).toEqual({ debugOverlay: false });
  });

  it("turns the overlay on only for a stored true", () => {
    expect(readSettings({ debugOverlay: true })).toEqual({ debugOverlay: true });
    expect(readSettings({ debugOverlay: false })).toEqual({ debugOverlay: false });
  });

  it("ignores values that are not booleans or not objects", () => {
    expect(readSettings({ debugOverlay: "true" })).toEqual({ debugOverlay: false });
    expect(readSettings({ debugOverlay: 1 })).toEqual({ debugOverlay: false });
    expect(readSettings("on")).toEqual({ debugOverlay: false });
    expect(readSettings(null)).toEqual({ debugOverlay: false });
  });
});
