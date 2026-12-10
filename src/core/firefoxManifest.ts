// The Firefox build's manifest: the Chrome one plus the add-on id Firefox requires and the first
// version with everything the canvas pipeline needs (new VideoFrame(video), Firefox 130).
// Firefox has no extension service worker: its background runs the same file as a script.
// AMO refuses new add-ons without data_collection_permissions: jutsucam collects nothing.
// Imported by scripts/build.mjs through Node's type stripping: keep this file free of imports.
export const GECKO_ID = "jutsucam@kasogit";
export const FIREFOX_MIN_VERSION = "130.0";

type Gecko = {
  browser_specific_settings: {
    gecko: { id: string; strict_min_version: string; data_collection_permissions: { required: string[] } };
  };
};
type Background = { background: { scripts: string[] } };

export function firefoxManifest<M extends { background: { service_worker: string } }>(manifest: M): Omit<M, "background"> & Background & Gecko {
  return {
    ...manifest,
    background: { scripts: [manifest.background.service_worker] },
    browser_specific_settings: {
      gecko: {
        id: GECKO_ID,
        strict_min_version: FIREFOX_MIN_VERSION,
        data_collection_permissions: { required: ["none"] },
      },
    },
  };
}
