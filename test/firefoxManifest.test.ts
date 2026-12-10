import { describe, expect, it } from "vitest";
import manifest from "../src/manifest.json";
import { firefoxManifest } from "../src/core/firefoxManifest";

describe("firefoxManifest", () => {
  it("adds the gecko add-on id and Firefox 130 as the minimum", () => {
    expect(firefoxManifest(manifest).browser_specific_settings).toEqual({
      gecko: { id: "jutsucam@kasogit", strict_min_version: "130.0" },
    });
  });

  it("keeps every Chrome manifest key as is", () => {
    const { browser_specific_settings, ...rest } = firefoxManifest(manifest);
    expect(browser_specific_settings).toBeDefined();
    expect(rest).toEqual(manifest);
  });

  it("leaves the Chrome manifest untouched", () => {
    const before = structuredClone(manifest);
    firefoxManifest(manifest);
    expect(manifest).toEqual(before);
    expect("browser_specific_settings" in manifest).toBe(false);
  });
});
