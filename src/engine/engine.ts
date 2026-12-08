import { CONNECT, MEET_ORIGIN } from "./protocol";

// Extension-origin page inside Meet: hands the page's port to a worker that runs the engine.
const worker = new Worker("worker.js");

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || event.origin !== MEET_ORIGIN) return;
  if (event.data?.type !== CONNECT || !event.ports[0]) return;
  worker.postMessage({ type: CONNECT }, [event.ports[0]]);
});
