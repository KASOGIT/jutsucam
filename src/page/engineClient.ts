import { CONNECT, ENGINE_IFRAME_ID, packFrame, unpackFrame, type EngineMessage, type TransportMode } from "../engine/protocol";

const PROBE_TIMEOUT_MS = 1000;

type Handlers = { onFrame(frame: VideoFrame): void; onFail(err: unknown): void };

// Page side of the engine link. The first frame sent opens the channel and probes whether a
// VideoFrame can be transferred to the extension worker; otherwise frames travel as pixel buffers.
export function connectEngine({ onFrame, onFail }: Handlers) {
  let state: "idle" | "connecting" | "ready" | "closed" = "idle";
  let port: MessagePort | null = null;
  let mode: TransportMode = "buffer";
  let probeTimer: ReturnType<typeof setTimeout> | undefined;

  const fail = (err: unknown) => {
    if (state === "closed") return;
    close();
    onFail(err);
  };

  const setMode = (next: TransportMode) => {
    if (state !== "connecting") return;
    clearTimeout(probeTimer);
    mode = next;
    port!.postMessage({ type: "mode", mode } satisfies EngineMessage);
    state = "ready";
    console.info(`[vanishcam] transport: ${mode}`);
  };

  const onMessage = (event: MessageEvent<EngineMessage>) => {
    const msg = event.data;
    if (msg.type === "probe") setMode(msg.ok ? "frame" : "buffer");
    else if (msg.type === "log") console.info(`[vanishcam engine] ${msg.message}`);
    else if (msg.type === "frame" && state === "ready") {
      try {
        onFrame(unpackFrame(msg));
      } catch (err) {
        fail(err);
      }
    }
  };

  const probe = (frame: VideoFrame) => {
    try {
      port!.postMessage({ type: "probe", frame } satisfies EngineMessage, [frame]);
    } catch {
      frame.close();
      setMode("buffer");
      return;
    }
    probeTimer = setTimeout(() => setMode("buffer"), PROBE_TIMEOUT_MS);
  };

  const connect = (probeFrame: VideoFrame) => {
    state = "connecting";
    const iframe = document.getElementById(ENGINE_IFRAME_ID) as HTMLIFrameElement | null;
    if (!iframe) {
      probeFrame.close();
      fail(new Error("engine iframe missing"));
      return;
    }
    const start = () => {
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = onMessage;
      iframe.contentWindow!.postMessage({ type: CONNECT }, new URL(iframe.src).origin, [channel.port2]);
      probe(probeFrame);
    };
    if (iframe.dataset.loaded) start();
    else iframe.addEventListener("load", start, { once: true });
  };

  function close() {
    state = "closed";
    clearTimeout(probeTimer);
    port?.close();
  }

  return {
    send(frame: VideoFrame, t: number) {
      if (state === "idle") return connect(frame);
      if (state !== "ready") return frame.close();
      packFrame(frame, mode, t)
        .then(([msg, transfer]) => port?.postMessage(msg, transfer))
        .catch(fail);
    },
    close,
  };
}
