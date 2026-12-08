import * as ort from "onnxruntime-web/wasm";
import { bestSign, rgbaToBgrChw, YOLOX_ANCHORS, YOLOX_SIZE } from "../core/yolox";
import type { SignerReply, SignerRequest } from "./protocol";

// onnxruntime-web's wasm run is synchronous: it lives in its own worker so the frame path never waits on it.
const post = (msg: SignerReply) => self.postMessage(msg);

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL("./ort/ort-wasm-simd-threaded.wasm", self.location.href).href };
const loading = ort.InferenceSession.create(new URL("./models/naruto_yolox_nano.onnx", self.location.href).href);
loading.then(
  () => post({ type: "ready" }),
  (err) => post({ type: "failed", message: String(err) }),
);

self.onmessage = async (event: MessageEvent<SignerRequest>) => {
  const { id, pixels } = event.data;
  try {
    const session = await loading;
    const input = new ort.Tensor("float32", rgbaToBgrChw(new Uint8ClampedArray(pixels), YOLOX_SIZE), [1, 3, YOLOX_SIZE, YOLOX_SIZE]);
    const start = performance.now();
    const out = await session.run({ [session.inputNames[0]]: input });
    const sample = bestSign(out[session.outputNames[0]].data as Float32Array, YOLOX_ANCHORS);
    post({ type: "sign", id, sample, ms: performance.now() - start });
  } catch (err) {
    post({ type: "error", id, message: String(err) });
  }
};
