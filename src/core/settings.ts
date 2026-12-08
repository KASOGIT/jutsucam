export type Settings = { debugOverlay: boolean };

// chrome.storage.local key, shared by the popup (writes) and the engine (reads).
export const SETTINGS_KEY = "settings";

export function readSettings(raw: unknown): Settings {
  const stored = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return { debugOverlay: stored.debugOverlay === true };
}
