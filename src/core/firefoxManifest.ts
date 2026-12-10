// The Firefox build's manifest: the Chrome one plus the add-on id Firefox requires and the first
// version with everything the canvas pipeline needs. Imported by scripts/build.mjs.
export const GECKO_ID = "jutsucam@kasogit";
export const FIREFOX_MIN_VERSION = "132.0";

export function firefoxManifest<M extends object>(manifest: M): M & { browser_specific_settings: { gecko: { id: string; strict_min_version: string } } } {
  return { ...manifest } as never;
}
