import { build } from "esbuild";
import { existsSync } from "node:fs";
import { copyFile, cp, mkdir } from "node:fs/promises";

const WASM = "node_modules/@mediapipe/tasks-vision/wasm";

await mkdir("dist/wasm", { recursive: true });
await build({
  entryPoints: {
    hook: "src/page/hook.main.ts",
    bridge: "src/page/bridge.isolated.ts",
    engine: "src/engine/engine.ts",
    worker: "src/engine/worker.ts",
    signer: "src/engine/signer.ts",
    popup: "src/popup/popup.ts",
  },
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "chrome120",
  // onnxruntime-web locates its wasm through import.meta.url, which an iife bundle does not have.
  define: { "import.meta.url": "self.location.href" },
});
await copyFile("src/manifest.json", "dist/manifest.json");
await copyFile("src/engine/engine.html", "dist/engine.html");
await copyFile("src/popup/popup.html", "dist/popup.html");
await copyFile("src/popup/popup.css", "dist/popup.css");
await cp("src/styles", "dist/styles", { recursive: true });
await cp("src/icons", "dist/icons", { recursive: true, filter: (f) => !f.endsWith(".svg") });
await cp("fonts", "dist/fonts", { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) await copyFile(`${WASM}/${f}`, `dist/wasm/${f}`);
await mkdir("dist/ort", { recursive: true });
await copyFile("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", "dist/ort/ort-wasm-simd-threaded.wasm");
await cp("models", "dist/models", { recursive: true });
// Optional user sound files, gitignored.
if (existsSync("sounds")) await cp("sounds", "dist/sounds", { recursive: true });
console.log("built dist/");
