import { ENGINE_IFRAME_ID } from "../engine/protocol";

// Runs in the isolated world, which can resolve extension URLs. The MAIN-world hook finds the
// iframe by id and waits for data-loaded before connecting.
const iframe = document.createElement("iframe");
iframe.id = ENGINE_IFRAME_ID;
iframe.src = chrome.runtime.getURL("engine.html");
iframe.style.display = "none";
iframe.addEventListener("load", () => (iframe.dataset.loaded = "1"), { once: true });
document.documentElement.appendChild(iframe);
