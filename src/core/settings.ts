export type Settings = { debugOverlay: boolean };

export const SETTINGS_KEY = "settings";

export function readSettings(_raw: unknown): Settings {
  return { debugOverlay: true };
}
