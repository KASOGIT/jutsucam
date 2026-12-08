import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";

await mkdir("dist", { recursive: true });
await build({
  entryPoints: { hook: "src/page/hook.main.ts" },
  outdir: "dist",
  bundle: true,
  format: "iife",
  target: "chrome120",
});
await copyFile("src/manifest.json", "dist/manifest.json");
console.log("built dist/");
