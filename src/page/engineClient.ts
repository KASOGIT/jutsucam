import type { SoundCue } from "../core/crowSound";
import { CONNECT, ENGINE_IFRAME_ID, packFrame, unpackFrame, type EngineMessage, type TransportMode } from "../engine/protocol";
import { log } from "./log";

const PROBE_TIMEOUT_MS = 1000;

type Handlers = {
  onFrame(frame: VideoFrame, sentMs: number): void;
  onCue?(cue: SoundCue, volume: number, monitor: boolean): void;
  onSound?(cue: SoundCue, bytes: ArrayBuffer): void;
  onFail(err: unknown): void;
};

// Page side of the engine link. The first frame sent opens the channel and probes whether a
// VideoFrame can be transferred to the extension worker; otherwise frames travel as pixel buffers.
// The worker answers every probe, so a probe timeout means the engine is not there: fail.
const DRAIN_MS = 1000;

export function connectEngine({ onFrame, onFail, onCue, onSound }: Handlers) {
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
    log.info(`transport: ${mode}`);
  };

  const onMessage = (event: MessageEvent<EngineMessage>) => {
    const msg = event.data;
    if (msg.type === "probe") setMode(msg.ok ? "frame" : "buffer");
    else if (msg.type === "cue") onCue?.(msg.cue, msg.volume ?? 1, msg.monitor ?? true);
    else if (msg.type === "sound") onSound?.(msg.cue, msg.bytes);
    else if (msg.type === "log") (msg.level === "error" ? log.error : log.info)(`engine: ${msg.message}`);
    else if (msg.type === "logs") log.setEnabled(msg.on);
    else if (msg.type === "error") fail(new Error(msg.message));
    else if (msg.type === "frame") {
      try {
        const frame = unpackFrame(msg);
        if (state === "ready") onFrame(frame, msg.t);
        else frame.close();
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
    probeTimer = setTimeout(() => fail(new Error("engine did not answer the probe")), PROBE_TIMEOUT_MS);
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
      if (state === "closed") return probeFrame.close();
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = onMessage;
      port.onmessageerror = () => fail(new Error("engine sent a frame this page cannot read"));
      iframe.contentWindow!.postMessage({ type: CONNECT }, new URL(iframe.src).origin, [channel.port2]);
      probe(probeFrame);
    };
    if (iframe.dataset.loaded) start();
    else iframe.addEventListener("load", start, { once: true });
  };

  // Replies already in flight carry transferred frames: a closed port would drop them unclosed, so
  // the port stays open a moment and onMessage closes whatever still arrives.
  function close() {
    state = "closed";
    clearTimeout(probeTimer);
    const draining = port;
    setTimeout(() => draining?.close(), DRAIN_MS);
  }

  return {
    send(frame: VideoFrame, t: number) {
      if (state === "idle") return connect(frame);
      if (state !== "ready") return frame.close();
      packFrame(frame, mode, t)
        .then(([msg, transfer]) => {
          try {
            port!.postMessage(msg, transfer);
          } catch (err) {
            if ("frame" in msg) msg.frame.close();
            throw err;
          }
        })
        .catch(fail);
    },
    close,
  };
}
