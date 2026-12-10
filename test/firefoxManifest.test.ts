import { describe, expect, it } from "vitest";
import manifest from "../src/manifest.json";
import { firefoxManifest } from "../src/core/firefoxManifest";

describe("firefoxManifest", () => {
  it("adds the gecko add-on id, Firefox 130 as the minimum and declares no data collection (required by AMO)", () => {
    expect(firefoxManifest(manifest).browser_specific_settings).toEqual({
      gecko: {
        id: "jutsucam@kasogit",
        strict_min_version: "130.0",
        data_collection_permissions: { required: ["none"] },
      },
    });
  });

  it("keeps every other Chrome manifest key as is", () => {
    const { browser_specific_settings, background, ...rest } = firefoxManifest(manifest);
    const { background: _, ...chrome } = manifest;
    expect(browser_specific_settings).toBeDefined();
    expect(rest).toEqual(chrome);
  });

  it("runs the badge background as a script, since Firefox has no extension service worker", () => {
    expect(manifest.background).toEqual({ service_worker: "background.js" });
    expect(firefoxManifest(manifest).background).toEqual({ scripts: ["background.js"] });
  });

  it("leaves the Chrome manifest untouched", () => {
    const before = structuredClone(manifest);
    firefoxManifest(manifest);
    expect(manifest).toEqual(before);
    expect("browser_specific_settings" in manifest).toBe(false);
  });
});
