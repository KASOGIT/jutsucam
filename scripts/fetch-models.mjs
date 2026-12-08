import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const MODELS = [
  {
    file: "hand_landmarker.task",
    url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
  },
];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

await mkdir("models", { recursive: true });
for (const { file, url, sha256: expected } of MODELS) {
  const path = `models/${file}`;
  const existing = await readFile(path).catch(() => null);
  if (existing && sha256(existing) === expected) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha256(buf) !== expected) throw new Error(`${file}: checksum mismatch`);
  await writeFile(path, buf);
  console.log(`fetched ${path}`);
}
