import { createLogger } from "./core/logger";
import { pauseBadge, readSettings, SETTINGS_KEY } from "./core/settings";

const log = createLogger("[jutsucam]", console);

// Keeps the toolbar badge in step with the stored pause, with no call tab open: the browser clears
// the badge on restart and on disable/enable, and the popup may be closed when the setting changes.
const showBadge = (raw: unknown) =>
  chrome.action.setBadgeText({ text: pauseBadge(readSettings(raw)) }).catch((err) => log.error(`badge not set: ${err}`));

const refresh = () =>
  chrome.storage.local.get(SETTINGS_KEY).then((stored) => showBadge(stored[SETTINGS_KEY]), (err) => log.error(`settings not read: ${err}`));

// Every start of this worker (browser start, install, update, re-enable, wake) sets the badge once.
refresh();
chrome.runtime.onStartup.addListener(refresh);
chrome.runtime.onInstalled.addListener(refresh);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[SETTINGS_KEY]) showBadge(changes[SETTINGS_KEY].newValue);
});
