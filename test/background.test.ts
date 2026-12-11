import { describe, expect, it } from "vitest";
import { BACKGROUND_MAX_CHARS, backdropPlan, coverCrop, dataUrlBytes, fitWithin, readBackground } from "../src/core/background";

describe("coverCrop", () => {
  it("cuts the top and bottom of a picture taller than the camera", () => {
    expect(coverCrop(1600, 1200, 1280, 720)).toEqual({ sx: 0, sy: 150, sw: 1600, sh: 900 });
  });

  it("cuts the sides of a picture wider than the camera", () => {
    expect(coverCrop(3840, 1080, 1920, 1080)).toEqual({ sx: 960, sy: 0, sw: 1920, sh: 1080 });
    expect(coverCrop(1920, 1080, 640, 480)).toEqual({ sx: 240, sy: 0, sw: 1440, sh: 1080 });
  });

  it("keeps the whole picture when the aspects match, whatever the size", () => {
    expect(coverCrop(1920, 1080, 1280, 720)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080 });
    expect(coverCrop(640, 360, 1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 640, sh: 360 });
  });

  it("fills a portrait camera from a landscape picture", () => {
    expect(coverCrop(1920, 1080, 720, 1280)).toEqual({ sx: 656, sy: 0, sw: 608, sh: 1080 });
  });
});

describe("fitWithin", () => {
  it("shrinks the long edge to the limit, keeping the aspect", () => {
    expect(fitWithin(4000, 3000, 1920)).toEqual({ width: 1920, height: 1440 });
    expect(fitWithin(1080, 4000, 1920)).toEqual({ width: 518, height: 1920 });
  });

  it("leaves a picture at or under the limit as is", () => {
    expect(fitWithin(800, 600, 1920)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1920, 1080, 1920)).toEqual({ width: 1920, height: 1080 });
  });

  it("shrinks one pixel past the limit", () => {
    expect(fitWithin(1921, 1921, 1920)).toEqual({ width: 1920, height: 1920 });
  });
});

describe("readBackground", () => {
  it("accepts an image data URL", () => {
    expect(readBackground("data:image/jpeg;base64,AAEC")).toBe("data:image/jpeg;base64,AAEC");
    expect(readBackground("data:image/png;base64,AAEC")).toBe("data:image/png;base64,AAEC");
  });

  it("refuses anything that is not an image data URL", () => {
    for (const raw of [undefined, null, 42, "", {}, "data:text/html,x", "https://example.com/a.jpg", "data:image/svg+xml,<svg/>"]) {
      expect(readBackground(raw)).toBeNull();
    }
  });

  it("accepts the size cap and refuses one character past it", () => {
    const head = "data:image/jpeg;base64,";
    expect(readBackground(head + "A".repeat(BACKGROUND_MAX_CHARS - head.length))).not.toBeNull();
    expect(readBackground(head + "A".repeat(BACKGROUND_MAX_CHARS - head.length + 1))).toBeNull();
  });
});

describe("dataUrlBytes", () => {
  it("decodes the base64 payload", () => {
    expect(Array.from(dataUrlBytes("data:image/png;base64,AAEC/w=="))).toEqual([0, 1, 2, 255]);
  });

  it("gives no bytes for an empty payload", () => {
    expect(dataUrlBytes("data:image/png;base64,").length).toBe(0);
  });
});

describe("backdropPlan", () => {
  const ready = { segmenter: true, settled: true };

  it("puts the person in front of the picture while the segmenter runs", () => {
    for (const state of ["IDLE", "CHARGING", "VANISH", "REAPPEAR"] as const) {
      expect(backdropPlan(state, "crowVanish", ready)).toBe("person");
      expect(backdropPlan(state, "dustCube", ready)).toBe("person");
    }
  });

  it("shows the picture alone while the models load", () => {
    expect(backdropPlan("IDLE", "fireball", { segmenter: false, settled: false })).toBe("picture");
  });

  it("falls back to the raw camera once the segmenter failed", () => {
    expect(backdropPlan("IDLE", "fireball", { segmenter: false, settled: true })).toBe("raw");
  });

  it("skips the backdrop while the vortex keeps the room over the whole frame", () => {
    expect(backdropPlan("VANISHED", "vortexVanish", ready)).toBe("none");
    expect(backdropPlan("VANISHED", "reaperSeal", ready)).toBe("picture");
  });

  it("shows the picture alone under the dust cube's room fade, with no segmenter run", () => {
    expect(backdropPlan("VANISHED", "dustCube", ready)).toBe("picture");
    expect(backdropPlan("VANISHED", "dustCube", { segmenter: false, settled: true })).toBe("picture");
  });

  it("keeps the backdrop for the other jutsus once vanished, since they show part of the frame", () => {
    for (const jutsu of ["crowVanish", "substitution", "shadowClones", "lightningBlade", "fireball", "hologram"] as const) {
      expect(backdropPlan("VANISHED", jutsu, ready)).toBe("person");
    }
  });
});
