import { build } from "esbuild";
import { existsSync } from "node:fs";
import { copyFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";

const WASM = "node_modules/@mediapipe/tasks-vision/wasm";
// `--firefox` writes the Firefox package into dist-firefox/; the Chrome one goes to dist/.
const firefox = process.argv.includes("--firefox");
const out = firefox ? "dist-firefox" : "dist";

await mkdir(`${out}/wasm`, { recursive: true });
await build({
  entryPoints: {
    hook: "src/page/hook.main.ts",
    bridge: "src/page/bridge.isolated.ts",
    engine: "src/engine/engine.ts",
    worker: "src/engine/worker.ts",
    signer: "src/engine/signer.ts",
    popup: "src/popup/popup.ts",
    background: "src/background.ts",
  },
  outdir: out,
  bundle: true,
  format: "iife",
  target: firefox ? "firefox130" : "chrome120",
  // onnxruntime-web locates its wasm through import.meta.url, which an iife bundle does not have.
  define: { "import.meta.url": "self.location.href" },
});
if (firefox) {
  // Imported only here: loading a .ts file needs Node's type stripping (22.18+), the Chrome build does not.
  const { firefoxManifest } = await import("../src/core/firefoxManifest.ts");
  const manifest = JSON.parse(await readFile("src/manifest.json", "utf8"));
  await writeFile(`${out}/manifest.json`, `${JSON.stringify(firefoxManifest(manifest), null, 2)}\n`);
} else {
  await copyFile("src/manifest.json", `${out}/manifest.json`);
}
await copyFile("src/engine/engine.html", `${out}/engine.html`);
await copyFile("src/popup/popup.html", `${out}/popup.html`);
await copyFile("src/popup/popup.css", `${out}/popup.css`);
await cp("src/styles", `${out}/styles`, { recursive: true });
await cp("src/icons", `${out}/icons`, { recursive: true, filter: (f) => !f.endsWith(".svg") });
await cp("fonts", `${out}/fonts`, { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) await copyFile(`${WASM}/${f}`, `${out}/wasm/${f}`);
await mkdir(`${out}/ort`, { recursive: true });
await copyFile("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm", `${out}/ort/ort-wasm-simd-threaded.wasm`);
await cp("models", `${out}/models`, { recursive: true });
// Optional user sound files, gitignored. A release build must not ship them: they may be audio only the user has rights to.
const release = process.argv.includes("--release");
if (!release && existsSync("sounds")) await cp("sounds", `${out}/sounds`, { recursive: true });
await mkdir(`${out}/licenses`, { recursive: true });
await copyFile("LICENSE", `${out}/LICENSE`);
await copyFile("THIRD_PARTY_NOTICES.md", `${out}/licenses/THIRD_PARTY_NOTICES.md`);
await copyFile("node_modules/@mediapipe/tasks-vision/LICENSE", `${out}/licenses/mediapipe-LICENSE`);
await copyFile("node_modules/@mediapipe/tasks-vision/NOTICE", `${out}/licenses/mediapipe-NOTICE`);
console.log(`built ${out}/`);
