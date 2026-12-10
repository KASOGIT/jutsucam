import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const MODELS = [

  {
    // Kazuhito00/NARUTO-HandSignDetection (MIT), YOLOX-Nano without embedded post-processing.
    file: "naruto_yolox_nano.onnx",
    url: "https://raw.githubusercontent.com/Kazuhito00/NARUTO-HandSignDetection/main/model/yolox/yolox_nano.onnx",
    sha256: "8a12da84bdf35fa68f11a53aca1e775f49c8545995a21e54b5a32be2d19d9901",
  },
  {
    // MediaPipe selfie segmenter (person mask), run only during VANISH and REAPPEAR.
    file: "selfie_segmenter.tflite",
    url: "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite",
    sha256: "191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b",
  },
  {
    // MediaPipe face landmarker (478 points incl. irises), run during CHARGING and VANISH for the eye glow.
    file: "face_landmarker.task",
    url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    sha256: "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
  },
  {
    // MediaPipe hand landmarker (21 points per hand), run only while the lightning blade is up.
    file: "hand_landmarker.task",
    url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
    sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
  },
  {
    // Space Grotesk (OFL), the popup's display face (design lock).
    file: "SpaceGrotesk.ttf",
    dir: "fonts",
    url: "https://raw.githubusercontent.com/google/fonts/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf",
    sha256: "acad6de1fc93436f5c0f1f4137751ef04f1aea3063e7036535970ffcfbd79f72",
  },
  {
    // Space Grotesk's license, shipped with the font in every package (OFL requires it).
    file: "OFL.txt",
    dir: "fonts",
    url: "https://raw.githubusercontent.com/google/fonts/main/ofl/spacegrotesk/OFL.txt",
    sha256: "564ce565c371c5e5bbf286006565a7c9aa55a9f56e7ca58d56e05d649dd61a72",
  },
];

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

for (const { file, dir = "models", url, sha256: expected } of MODELS) {
  await mkdir(dir, { recursive: true });
  const path = `${dir}/${file}`;
  const existing = await readFile(path).catch(() => null);
  if (existing && sha256(existing) === expected) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (sha256(buf) !== expected) throw new Error(`${file}: checksum mismatch`);
  await writeFile(path, buf);
  console.log(`fetched ${path}`);
}
