// The Firefox build's manifest: the Chrome one plus the add-on id Firefox requires and the first
// version with everything the canvas pipeline needs (requestVideoFrameCallback, Firefox 132).
// Imported by scripts/build.mjs through Node's type stripping: keep this file free of imports.
export const GECKO_ID = "jutsucam@kasogit";
export const FIREFOX_MIN_VERSION = "132.0";

type Gecko = { browser_specific_settings: { gecko: { id: string; strict_min_version: string } } };

export function firefoxManifest<M extends object>(manifest: M): M & Gecko {
  return { ...manifest, browser_specific_settings: { gecko: { id: GECKO_ID, strict_min_version: FIREFOX_MIN_VERSION } } };
}
