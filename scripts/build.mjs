import { build } from "esbuild";
import { copyFile, cp, mkdir } from "node:fs/promises";

const WASM = "node_modules/@mediapipe/tasks-vision/wasm";

await mkdir("dist/wasm", { recursive: true });
await build({
  entryPoints: {
    hook: "src/page/hook.main.ts",
    bridge: "src/page/bridge.isolated.ts",
    engine: "src/engine/engine.ts",
    worker: "src/engine/worker.ts",
  },
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "chrome120",
});
await copyFile("src/manifest.json", "dist/manifest.json");
await copyFile("src/engine/engine.html", "dist/engine.html");
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) await copyFile(`${WASM}/${f}`, `dist/wasm/${f}`);
await cp("models", "dist/models", { recursive: true });
console.log("built dist/");
