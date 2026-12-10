import { describe, expect, it } from "vitest";
import type { Effect } from "../src/core/effectController";
import { applyJutsu, cueVolume, DEFAULT_SETTINGS, pauseBadge, readSettings } from "../src/core/settings";

const defaults = {
  paused: false,
  usePicture: true,
  debugOverlay: false,
  consoleLogs: false,
  sound: { enabled: true, volume: 1, monitor: true },
  jutsus: { crowVanish: { crows: true, genjutsu: true, eyes: "mangekyo" }, shadowClones: { chakra: true, charm: false }, lightningBlade: { dim: true, faceLight: true, sparks: true } },
};

describe("readSettings", () => {
  it("gives today's full effect with sound on and the overlay off when nothing is stored", () => {
    expect(readSettings(undefined)).toEqual(defaults);
    expect(readSettings({})).toEqual(defaults);
    expect(DEFAULT_SETTINGS).toEqual(defaults);
  });

  it("keeps an old stored debug overlay", () => {
    expect(readSettings({ debugOverlay: true })).toEqual({ ...defaults, debugOverlay: true });
  });

  it("keeps console logs off unless stored on, independent of the overlay", () => {
    expect(readSettings({ consoleLogs: true })).toEqual({ ...defaults, consoleLogs: true });
    expect(readSettings({ debugOverlay: true }).consoleLogs).toBe(false);
  });

  it("reads every stored value", () => {
    const stored = {
      paused: true,
      usePicture: false,
      debugOverlay: true,
      consoleLogs: true,
      sound: { enabled: false, volume: 0.4, monitor: false },
      jutsus: { crowVanish: { crows: false, genjutsu: false, eyes: "none" }, shadowClones: { chakra: false, charm: true }, lightningBlade: { dim: false, faceLight: true, sparks: false } },
    };
    expect(readSettings(stored)).toEqual(stored);
  });

  it("keeps jutsus on unless a pause is stored, and keeps a stored pause", () => {
    expect(readSettings({}).paused).toBe(false);
    expect(readSettings({ paused: false }).paused).toBe(false);
    expect(readSettings({ paused: true })).toEqual({ ...defaults, paused: true });
  });

  it("uses a stored background picture unless switched to the room photo", () => {
    expect(readSettings({ usePicture: false }).usePicture).toBe(false);
    for (const usePicture of [undefined, "false", 0, null, {}]) expect(readSettings({ usePicture }).usePicture).toBe(true);
  });

  it("does not pause on a stored pause of the wrong type", () => {
    for (const paused of ["true", 1, 0, null, {}, []]) expect(readSettings({ paused }).paused).toBe(false);
  });

  it("keeps charm mode off for settings stored before it existed", () => {
    expect(readSettings({ jutsus: { shadowClones: { chakra: false } } }).jutsus.shadowClones).toEqual({ chakra: false, charm: false });
  });

  it("ignores the jutsu stored by the removed picker", () => {
    expect(readSettings({ jutsu: "shadowClones" })).toEqual(defaults);
    expect(readSettings({ jutsus: { crowVanish: { eyes: "sharingan" } } }).jutsus.crowVanish.eyes).toBe("sharingan");
  });

  it("clamps the volume to 0..1 and defaults a non-number to 1", () => {
    const vol = (volume: unknown) => readSettings({ sound: { volume } }).sound.volume;
    expect(vol(-0.5)).toBe(0);
    expect(vol(0)).toBe(0);
    expect(vol(1.5)).toBe(1);
    expect(vol("0.5")).toBe(1);
    expect(vol(Number.NaN)).toBe(1);
  });

  it("takes the default for any field of the wrong type, and for an unknown jutsu or eyes style", () => {
    expect(readSettings({ debugOverlay: "true" })).toEqual(defaults);
    expect(readSettings({ debugOverlay: 1 })).toEqual(defaults);
    expect(readSettings({ consoleLogs: "true" })).toEqual(defaults);
    expect(readSettings("on")).toEqual(defaults);
    expect(readSettings(null)).toEqual(defaults);
    expect(readSettings({ sound: "off", jutsus: null })).toEqual(defaults);
    expect(readSettings({ sound: { enabled: "no" } })).toEqual(defaults);
    expect(readSettings({ sound: { monitor: "yes" } })).toEqual(defaults);
    expect(readSettings({ jutsus: { crowVanish: { crows: 0, genjutsu: "off", eyes: "rinnegan" } } })).toEqual(defaults);
    expect(readSettings({ jutsus: { shadowClones: { chakra: "yes" } } })).toEqual(defaults);
    expect(readSettings({ jutsus: { shadowClones: { charm: "on" } } })).toEqual(defaults);
    expect(readSettings({ jutsus: { lightningBlade: { dim: 1, faceLight: null, sparks: "no" } } })).toEqual(defaults);
  });

});

describe("applyJutsu", () => {
  const effect: Effect = { face: true, segmenter: true, glow: 0.8, vanish: 0.3, sinceVanishMs: 400, morph: 1, flare: 0.5, atmosphere: 0.7, lightning: 0.4 };
  const cfg = { crows: true, genjutsu: true, eyes: "mangekyo" as const };

  it("leaves the effect as is with everything on", () => {
    expect(applyJutsu(effect, cfg)).toEqual(effect);
  });

  it("drops the tint, vignette and lightning with the genjutsu off", () => {
    expect(applyJutsu(effect, { ...cfg, genjutsu: false })).toEqual({ ...effect, atmosphere: 0, lightning: null });
  });

  it("keeps three tomoe with no Mangekyo and no flare for the plain Sharingan", () => {
    expect(applyJutsu(effect, { ...cfg, eyes: "sharingan" })).toEqual({ ...effect, morph: 0, flare: 0 });
  });

  it("draws no eyes at all for none", () => {
    expect(applyJutsu(effect, { ...cfg, eyes: "none" })).toEqual({ ...effect, glow: 0, morph: 0, flare: 0 });
  });

  it("never changes the vanish itself, and does not mutate its input", () => {
    const before = { ...effect };
    const out = applyJutsu(effect, { crows: false, genjutsu: false, eyes: "none" });
    expect([out.face, out.segmenter, out.vanish, out.sinceVanishMs]).toEqual([true, true, 0.3, 400]);
    expect(effect).toEqual(before);
  });
});

describe("pauseBadge", () => {
  it("shows OFF on the toolbar icon while jutsus are paused, nothing otherwise", () => {
    expect(pauseBadge({ ...DEFAULT_SETTINGS, paused: true })).toBe("OFF");
    expect(pauseBadge({ ...DEFAULT_SETTINGS, paused: false })).toBe("");
  });
});

describe("cueVolume", () => {
  it("is null when the sound is off or silent, else the volume", () => {
    expect(cueVolume({ enabled: false, volume: 0.8, monitor: true })).toBeNull();
    expect(cueVolume({ enabled: true, volume: 0, monitor: true })).toBeNull();
    expect(cueVolume({ enabled: true, volume: 0.25, monitor: true })).toBe(0.25);
    expect(cueVolume({ enabled: true, volume: 1, monitor: true })).toBe(1);
  });
});
