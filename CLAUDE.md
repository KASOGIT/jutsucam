# jutsucam

Chrome and Firefox extension (MV3, loaded unpacked, public on GitHub as KASOGIT/jutsucam, MIT) that swaps the camera feed in Google Meet, Discord and Microsoft Teams web (call sites listed in `src/core/callSites.ts`; the manifest `matches` must equal it, tested) for a processed one: hand seal, red eyes, crows, empty room. Plan and decisions: `docs/plans/vanish-jutsu.md`.

## Commands
- Test: `npx vitest run` (single file: `npx vitest run test/<file>.test.ts`)
- Type-check: `npx tsc --noEmit`
- Lint: none
- Build: `npm run build` (fetches the checksummed MediaPipe models into `models/`, then bundles into `dist/`). Load `dist/` in `chrome://extensions` (developer mode, Load unpacked) and press reload there after each build. Firefox: `npm run build:firefox` writes `dist-firefox/` with the manifest from `src/core/firefoxManifest.ts` (gecko id `jutsucam@kasogit`, min version 130); load it in `about:debugging` as a temporary add-on.

## Layout
- `src/core/`: pure modules, no browser APIs, unit-tested under Node.
- `src/page/`: content scripts on the call sites (meet.google.com, discord.com, the three Teams origins). `hook.main.ts` runs in the MAIN world (swaps the camera); `bridge.isolated.ts` injects the hidden engine iframe. Firefox has no `MediaStreamTrackProcessor`/`MediaStreamTrackGenerator` on window, so `src/core/pipelineKind.ts` picks a canvas pipeline there (a 1px near-transparent video kept in the page, read on a timer with `new VideoFrame(video)`, canvas `captureStream(0)` + `requestFrame()`, which Firefox has on the stream, not the track). Firefox freezes a detached video on its first frame and fires `requestVideoFrameCallback` only for a painted one, so neither a detached video nor that callback works there. Both pipelines share `createEngineStep()`. Any browser API added to page or engine code must exist in both Chrome and Firefox, or come with a fallback.
- `src/background.ts`: owns the toolbar badge (`OFF` while `settings.paused`), set on startup, install and every settings change. Chrome runs it as the MV3 service worker; Firefox has none, so `firefoxManifest()` turns it into `background.scripts`.
- `src/engine/`: extension-origin iframe and its worker (MediaPipe, drawing). The page and the worker talk over a MessageChannel; frames travel as VideoFrames or pixel buffers (probed at connect). The worker draws the scene on a 2D canvas; `compositor.ts` (WebGL2, built at connect) uploads it as the base texture, draws the sprites (crows, feathers, smoke) on top and is the output (`gl.readPixels` for the buffer exit). Without WebGL2 or after a context loss the 2D canvas is the output and sprites are off. Anything drawn on the 2D canvas sits under the sprites. On IDLE frames with a background picture (no debug overlay), the compositor also draws the person over the picture itself with a GPU guided matte (`compositePlan` base `person`); the 2D canvas still gets the coarse composite underneath, so a GL failure never shows the room. The matte self-tests at connect against `src/core/guidedMask.ts` (the Node oracle): change the shaders and the oracle together.
- The popup talks to the engine frames through `chrome.storage` (`src/engine/requestChannel.ts`: request key, id-tagged reply key), never `chrome.runtime.sendMessage`: Firefox does not deliver runtime messages to an extension frame embedded in a web page, while storage changes reach it.
- Background picture (`src/core/background.ts`): the popup shrinks and re-encodes the chosen file to a JPEG data URL under `chrome.storage.local` key `background`; `engine.ts` forwards it to the worker, which puts the person in front of it on every frame (one segmenter run per frame, shared through `segMemo`) and uses it as the empty-room photo without colour matching. Paused stays the raw camera.
- Browser glue is checked by hand in a real call; console lines start with `[jutsucam]` and print only with the Console logs setting on (errors always print). Page code logs through `src/page/log.ts`, the worker through its `log()`; never call `console` directly.
- `sounds/` is gitignored and optional: `vanish.mp3`, `reappear.mp3`, `clones.mp3`, `clonesPop.mp3`, `blade.mp3`, `bladeEnd.mp3`, `substitution.mp3`, `substitutionEnd.mp3`, `fireballCharge.mp3`, `fireball.mp3`, `fireballEnd.mp3`, `hologram.mp3`, `hologramEnd.mp3`, `dustCubeCharge.mp3`, `dustCube.mp3`, `dustCubeEnd.mp3`, `vortexCharge.mp3`, `vortex.mp3`, `vortexEnd.mp3`, `reaperCharge.mp3`, `reaper.mp3` and `reaperEnd.mp3` there replace the generated sound for that cue (the user supplies them; never commit or download copyrighted audio).
- `models/` and `fonts/` are gitignored: add a model or font by appending its URL and sha256 (and `dir` for a font) to `scripts/fetch-models.mjs`.
- UI (`src/popup/`, `src/styles/`) follows the design lock in `.claude/rules/design.md`. Firefox closes the toolbar popup when a file dialog opens, so the picture picker opens the popup page in a tab there (`popup.html?tab`).
- Logo: `src/icons/icon.svg` (token colors only) is the source; the committed PNGs are rendered from it with `rsvg-convert -w N -h N src/icons/icon.svg -o src/icons/iconN.png` for N in 16, 32, 48, 128.

## Git
- Base branch `main`. Plans in `docs/plans/`.

## Escalate
- New dependencies beyond typescript, esbuild, vitest, @types/chrome, @mediapipe/tasks-vision, onnxruntime-web (approved 2026-12-08 for the Naruto hand-sign model).
- Anything that publishes the extension (Chrome Web Store, releases). Pushing to the public GitHub repo needs the developer's OK too.
