# vanishcam

Personal Chrome extension (MV3, loaded unpacked) that swaps the Google Meet camera feed for a processed one: hand seal, red eyes, crows, empty room. Plan and decisions: `docs/plans/vanish-jutsu.md`.

## Commands
- Test: `npx vitest run` (single file: `npx vitest run test/<file>.test.ts`)
- Type-check: `npx tsc --noEmit`
- Lint: none
- Build: `npm run build` (fetches the checksummed MediaPipe models into `models/`, then bundles into `dist/`). Load `dist/` in `chrome://extensions` (developer mode, Load unpacked) and press reload there after each build.

## Layout
- `src/core/`: pure modules, no browser APIs, unit-tested under Node.
- `src/page/`: content scripts on meet.google.com. `hook.main.ts` runs in the MAIN world (swaps the camera); `bridge.isolated.ts` injects the hidden engine iframe.
- `src/engine/`: extension-origin iframe and its worker (MediaPipe, drawing). The page and the worker talk over a MessageChannel; frames travel as VideoFrames or pixel buffers (probed at connect).
- `test/fixtures/`: hand recordings from the Meet console (`vanishcam.record(5)` downloads one). Tests import them as JSON modules: no `node:fs`, since `@types/node` is not a dependency.
- Browser glue is checked by hand in a real call; console lines start with `[vanishcam]`.
- `models/` is gitignored: add a model by appending its URL and sha256 to `scripts/fetch-models.mjs`.

## Git
- Base branch `main`. Plans in `docs/plans/`.

## Escalate
- New dependencies beyond typescript, esbuild, vitest, @types/chrome, @mediapipe/tasks-vision, onnxruntime-web (approved 2026-12-08 for the Naruto hand-sign model).
- Anything that publishes the extension.
