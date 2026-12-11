# Vanish jutsu webcam effect (macOS)

## Question
Reproduce the Instagram effect (nicosmartworking, "Karasu Bunshin no Meeting"): the user makes a hand seal, their eyes glow red, then they burst into crows and vanish, leaving the empty room behind. Target narrowed to Google Meet in Chrome on macOS (see Decision). Reuse an existing repo, build our own, or extend the macOS camera Reactions?

## Constraints
- The original is "VanishCam v2", a Windows Python app on an RTX 4070. Its code loads a licence config ("the EXE must carry a valid client licensing config"), so it is closed and paid. No public source found.
- macOS Reactions cannot be extended. `AVCaptureReactionType` is a fixed list (balloons, confetti, fireworks, hearts, lasers, rain, thumbs up). Apps can only trigger those built-in effects (`performEffect(for:)`) in their own capture session. There is no API for custom gestures or effects.
- A custom feed reaches Zoom, Meet and Teams only through a virtual camera. Two ways:
  - OBS Virtual Camera, which pyvirtualcam uses on macOS (OBS 30+).
  - Our own CoreMediaIO Camera Extension. This needs Developer ID signing, notarization and the system-extension entitlement. This Mac has only an "Apple Development" identity.
- Machine: arm64, macOS 26.7.4, Xcode 27.2. System python is 3.15; `/usr/local/bin/python3.12` exists. `mediapipe` 1.3.0 has an arm64 wheel; `pyvirtualcam` 0.15.0 supports cp39 to cp314 only, so pin Python 3.12. OBS is not installed.
- Not verified: pyvirtualcam on macOS 14+ has an open "OBS backend not detected" report, and ModernGL on macOS 26 is untested. M0 settles both.

## Prior art (GitHub, checked 2026-12-08)
| Repo | What | License | Use |
|---|---|---|---|
| vmmendozae/vanishcam | macOS notch app (Swift) driving a Python engine (OpenCV + MediaPipe, OBS virtual cam), plus a Chrome extension for Meet. Effects: Goku, Naruto, Particles, **Itachi** (hands together at the chest). | **None** (all rights reserved) | Closest match. We can run it locally to see the result; we cannot copy its code. |
| tanmayybuilds/VanishCam | Python + MediaPipe + OBS virtual cam, several meme vanish modes. 28 stars. Labelled Windows. | **MIT** | Legal base to fork. Port to macOS. |
| jojin1709/VanishCam | Chrome extension for Meet: snap your fingers, dissolve into particles, empty room left behind. | All rights reserved | Reference only. |
| Kazuhito00/NARUTO-HandSignDetection | YOLOX model for Naruto seals, including the prayer seal (合掌). | Not checked | Fallback if the landmark rule fails. |

## Rejected paths
- **macOS Reactions**: the set is fixed (see Constraints).
- **Python with OBS** (fork of tanmayybuilds, MIT): rejected because the developer does not want OBS.
- **Native Swift with a CoreMediaIO Camera Extension**: blocked. The `system-extension.install` entitlement needs a paid Developer Program team, and team Y6PVB43S33 is a free Personal Team the developer will not upgrade. The only other route, `systemextensionsctl developer on`, needs SIP off.
- **Using vmmendozae/vanishcam or jojin1709/VanishCam as is**: they have no usable license. They stay reference only, and we copy no code.

## Decision
2026-12-08, developer: **personal Chrome extension (MV3, loaded unpacked), Google Meet only.** No paid account, no OBS, no macOS signing. Zoom and Teams are out of scope. (2026-12-09: Discord web added, see `discord-web.md`; Teams web added, see `teams-web.md`.)

Follow-up answers, same day:
- On engine failure, fall back to the raw camera.
- The five dependencies are approved.
- jutsucam gets its own git repo.
- Crow and feather sprites are drawn procedurally, so there is no asset licence to check.

## Constraints (Chrome)
- Measured in Chrome 158:
  - `MediaStreamTrackProcessor` and `MediaStreamTrackGenerator` exist on window only.
  - `VideoTrackGenerator` is not exposed.
- `@mediapipe/tasks-vision` 1.3.0 (Apache-2.0):
  - its wasm glue loads through a `<script>` tag in a window, or `importScripts` in a worker
  - models are not in the package and must be downloaded and bundled
  - MV3 forbids remote code
- The extension CSP `script-src 'self' 'wasm-unsafe-eval'` applies to extension pages only. A MAIN-world script runs under Meet's own CSP, which may block wasm (unconfirmed).
- `requestAnimationFrame` stops in a hidden tab, so a main-thread canvas pipeline would freeze the camera.
- Not verified: whether Meet breaks with an overridden `getUserMedia` (constraints, `track.getSettings`, device switching, Meet's own effects).

## Options
- **(a) All in MAIN world.** `getUserMedia` hook, MediaPipe, canvas and `captureStream`. 5-7 dev-days. It dies if Meet's CSP blocks wasm, and it freezes in a hidden tab.
- **(b) Worker in an extension-origin iframe.**
  - The MAIN hook creates a processor and a generator and only swaps the stream.
  - A hidden extension iframe owns a worker that runs MediaPipe and WebGL2 on an OffscreenCanvas. It has extension CSP and same-origin wasm, models and plate.
  - Frames cross the boundary in both directions.
  - 7-11 dev-days.

## Recommendation
Option **(b)**: it is the only option that survives a blocked wasm in MAIN, and it does not freeze in a hidden tab.

Unverified condition: frames must cross from the page to the extension iframe, which is another origin and possibly another process. Try a transferred stream first, then `VideoFrame.copyTo` pixel buffers (1.4 to 3.7 MB per frame per direction). If neither works and MAIN allows wasm, fall back to computing in the page origin. Otherwise stop and reassess.

## Architecture
- Layout (`src/`):
  - `core/`: pure, runs in Node. `sealDetector`, `vanishStateMachine` (clock injected), `plateStore` (backend injected), `compositeCpu` (reference for tests).
  - `page/`: `hook.main.ts` (MAIN world, `document_start`) and `bridge.isolated.ts` (injects the iframe and passes `chrome.runtime.getURL` values).
  - `engine/`: `engine.html`, `worker.ts`, `mediapipeAdapter`, WebGL2 `renderer`, `idbPlateBackend`.
  - `popup/`: plate capture, warnings, fixture recorder toggle.
- Inference gated by state, to fit the frame budget:
  - hand-sign model in its own worker, one request in flight (about 1 frame in 3); the MediaPipe hand tracker was dropped on 2026-12-08 once the seal came from the sign model
  - face landmarks in CHARGING and VANISH (changed 2026-12-08: the eyes stay red while the crows burst out)
  - segmenter only in VANISH and REAPPEAR (VANISHED shows the plate as is)
  - `effectController` turns the state and the time spent in it into the gating above, the glow (0 to 1 over CHARGING, 1 to 0 over VANISH) and the vanish (0 to 1 over VANISH, 1 in VANISHED, 1 to 0 over REAPPEAR), all linear
- Rendering: Canvas2D in M1 for the glow and the plate reveal (decided 2026-12-08); WebGL2 arrives with the crows in M2. M2 target: WebGL2 on its own canvas, about 2000 instanced crow sprites sampled from the mask. MediaPipe keeps its own OffscreenCanvas context.
- Toolchain: TypeScript, esbuild and Vitest.
  - `scripts/build.mjs` bundles one IIFE per entry, then copies the manifest, HTML, `vision_wasm_internal.{js,wasm}` and `models/*` into `dist/`.
  - Models come from a one-off download script with checksums.
  - Vite and CRXJS rejected: no multi-entry IIFE build.
- Dependencies to approve: typescript, esbuild, vitest, @types/chrome, @mediapipe/tasks-vision.

## Spec (literals)
- Input: Meet's `getUserMedia` video request. Output: a MediaStream with processed 1280x720 video at about 30 fps, plus the original audio.
- Plate: a toolbar popup button captures it with nobody in frame, after a 3 s countdown; the popup previews the stored plate and warns when none exists. Stored in the extension's IndexedDB (one partition for all Meet tabs). Known limit: with several Meet tabs open, the popup shows the first tab's answer; one call at a time is the supported case.
- Seal: the Tiger sign (寅: index and middle fingers of both hands up and pressed together, the other fingers interlocked). MediaPipe merges that pose into one hand, so the landmark rule (palms together) was dropped on 2026-12-08 for the Naruto hand-sign model (Kazuhito00/NARUTO-HandSignDetection, YOLOX-Nano ONNX, MIT code) run with onnxruntime-web, approved as a new dependency. Confirmed in Meet the same day.
  - Input: the frame letterboxed top-left into 416x416 on grey 114, BGR planes, 0-255 floats. Output: 3549 rows of [box, objectness, 16 class scores]; the sign is the class with the best objectness x class score. Model class 2 is Tora(Tiger) (labels.csv read at class + 1).
  - Seal enters at a Tiger score of 0.5, holds at 0.3, and survives misses (or frames where the model did not run) for 250 ms after the last qualifying sample.
  - One inference at a time, off the frame path; its result feeds the seal on the next frame.
- State machine (clock injected):
  - IDLE -> CHARGING: a plate exists and the seal holds for 150 ms. Red iris glow starts.
  - CHARGING -> IDLE: the seal is false for more than 250 ms.
  - CHARGING -> VANISH: the seal holds and 1000 ms have passed in CHARGING. Crows spawn.
  - VANISH -> VANISHED: after 2500 ms; output equals the plate.
  - VANISHED -> REAPPEAR: the seal is released once, then holds for 1000 ms.
  - REAPPEAR -> IDLE: after 2000 ms. It re-arms only after the seal is released.
- Errors:
  - No plate: the seal is ignored and the popup shows a warning.
  - Engine failure (worker error, or no frame for 500 ms): the output falls back to the raw camera track, in any state.
  - Camera denied: the original rejection is rethrown.
  - Audio-only requests pass through untouched.
  - `stop()` stops the real track, so the camera light turns off.

## Test plan (Vitest, RED first)
- `yolox` (letterbox size, BGR CHW conversion, best class decoding, labels) and `signSeal` (enter 0.5, hold 0.3, 250 ms grace, null samples).
- `vanishStateMachine`:
  - with no plate, it stays IDLE
  - seal held 149 ms: IDLE; 150 ms: CHARGING
  - seal lost for 251 ms: CHARGING returns to IDLE; lost for 200 ms: it stays
  - 1000 ms in CHARGING reaches VANISH
  - a seal during VANISH is ignored
  - VANISHED is reached at 2500 ms
  - a held seal never triggers REAPPEAR before a release
  - REAPPEAR returns to IDLE at 2000 ms
- `compositeCpu`: in VANISHED the output equals the plate; with an empty mask the output equals the input frame.
- Hook, with a fake `mediaDevices`:
  - when the engine stops producing frames for 500 ms, the output switches to the raw frames
  - an audio-only request is untouched (until M3 sound: with the mic mix, its mic is swapped for the mix)
  - a rejection is rethrown
  - `stop()` stops the real track
  - two calls leave one pipeline
- Fixtures: a popup toggle records 5 s of `{t, w, h, hands}` per frame and downloads the JSON into `test/fixtures/`. Record three poses (prayer, apart, fists) and derive the rest by transform. Replay with `t` as the clock.
- Manual:
  - a second participant sees the effect
  - the camera toggle works
  - the feed survives 60 s with the tab hidden
  - fps counter
  - visual quality

## Milestones
- **M0 (gate, 1-2 days)**:
  1. A pattern drawn page-side goes into the generator. A second participant sees it as my camera; it survives a camera toggle and 60 s with the tab hidden; `stop()` turns the camera light off.
  2. The pattern is drawn in the extension worker. This retires the iframe CSP and frame-crossing risks.
  3. A wasm probe in MAIN, and one HandLandmarker created in the worker.
- **M0 result (2026-12-08, Chrome on macOS 26, real Meet call): passed.**
  - Step 1: page-side pattern seen by the other participant; camera toggle, hidden tab and LED off all OK.
  - Step 2: worker in the extension iframe drives the feed. Transport probe says `buffer`: VideoFrame does not cross from Meet to the extension iframe, so pixels are copied both ways. It still sustains about 30 fps (about 148 frames per 5 s).
  - Step 3: `wasm in page: allowed` (Meet CSP has `unsafe-eval`). HandLandmarker runs on the GPU delegate in the worker at 12 to 26 ms per frame (about 17 ms typical).
  - Consequence for M1: hands alone take about half of the 33 ms budget, so the face and segmentation models must be gated by state as planned. If the copies plus models overrun, the fallback is to run only inference in the worker on a downscaled frame and composite in the page (wasm is allowed there).
- M1 (2-3 days): three models, core wiring, glow, plate reveal, fps counter, fixture recorder. Retires model loading and the frame budget.
- M1 result (2026-12-08, real Meet call): passed. Tiger seal, plate popup, segmented vanish and reappear, red iris glow, 30 fps. The fixture recorder was dropped with the landmark seal.
- M2 (2-3 days): 2000 instanced crows, reappear. Spec:
  - One flight per crow, in flight time `s` from 0 to 1. The worker passes `effect.vanish` as `s`: VANISH plays the flight forward (crows burst out of the body as it fades), REAPPEAR plays it backward (crows fly in and land as the body returns). Crows draw only in VANISH and REAPPEAR.
  - Spawn: at the first frame of VANISH or REAPPEAR with a mask, sample 2000 points where the mask confidence is >= 0.5 (normalized coordinates); no person pixel means no crows. Seeded random, so a run is reproducible in tests.
  - Each crow: start point, unit direction away from the mask centroid plus an upward bias, speed 0.6 to 1.4 screen widths per flight, delay 0 to 0.4 of `s`, flight span 0.6 of `s`, size 18 to 42 px at 720p, flap phase.
  - `crowFrame(crow, s)`: hidden before its delay and after its span; position = start + direction * speed * local, rising by 0.25 * local^2; alpha ramps in over the first 15% of the local flight and out over the last 30%; size grows from 0.6x to 1.2x; flap frame cycles 4 frames, 6 flaps per flight; heading follows the direction.
  - Renderer: WebGL2 on its own OffscreenCanvas in the worker, one instanced quad per crow, a 4-frame black crow atlas drawn procedurally with Canvas2D, composited onto the 2D canvas after the plate reveal and before the overlay text. If WebGL2 is not available, crows are skipped and the vanish still runs.
- Superseded 2026-12-11 by `docs/plans/crow-realism.md`: 600 crows in three size tiers, 8-frame procedural atlas at 256 px cells, curved banked flight.
- M2 result (2026-12-08, real Meet call): passed. 2000 crows burst out and fly back at 30 fps; the eyes stay red through VANISH (face model now runs in CHARGING and VANISH).
- M3 (1-2 days): polish. Done: debug overlay off by default (popup toggle, `chrome.storage.local`), crow motion trail, crows spawn only in the first 10% of a phase.
- M3 sound (decided 2026-12-08: mixed into the outgoing mic so the call hears it). Spec:
  - Hook: any `getUserMedia` call with `audio` gets its audio track swapped for a Web Audio mix (mic source -> destination, plus the effect sounds -> destination), disguised like the video track (label, settings, constraints forwarded to the raw mic; the mic stops when the last clone stops). Video-only and audio-only calls are both handled; Meet may ask for them separately.
  - Cue: the worker posts `{type: "cue", cue: "vanish" | "reappear"}` on the port when the state enters VANISH or REAPPEAR; the page forwards it to every live audio mix.
  - Sound: procedural, no asset. A pure `crowSoundPlan(cue, rand)` lists timed events (caws: pitch-swept filtered noise bursts; flaps: amplitude-modulated noise), about 2.5 s for vanish and 2 s for reappear, and the page renders them with Web Audio.
  - Failure: if the AudioContext cannot start or the mix fails, the raw mic is returned untouched.
  - Known risk: Meet's noise suppression may soften the caws; check in a call.
  - Found in a call (2026-12-08): Meet holds two mic streams at once, one with browser processing and one raw (all processing off, latency 0.01) for its own audio pipeline, and sends that pipeline's output (`replaceTrack` with a track that is not ours). So each mic request keeps its own mix until its own output stops; the camera keeps "latest request wins".

Total: about 7-11 dev-days.

## M4: Sharingan eyes (decided 2026-12-08)
Replace the plain red iris glow with a Sharingan iris while the face model runs (CHARGING and VANISH). Spec:
- `sharinganEyes(landmarks, width, height, glow)` in `src/core/sharingan.ts`: `[]` when glow <= 0 or fewer than 478 landmarks; otherwise one eye per iris, iris 468 with eye contour [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7] and iris 473 with [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398]. Each eye: center x, y in px, radius = mean distance of the 4 iris ring points in px (the iris itself, no scale), alpha = min(1, glow), contour = those 16 points in px, in that order.
- `createTomoeSpin().update(tMs, glow)`: angle in radians. The first call returns 0. Then angle += glow * 3π * dt / 1000 (1.5 turns a second at full glow), with dt clamped to [0, 100] ms so a stall or a clock step does not jump.
- `tomoePoints(x, y, radius, angle)`: the 3 tomoe centers at 0.55 * radius from the center, at angle + k * 2π/3 for k = 0, 1, 2.
- Drawing (worker, checked by eye in a call): clipped to the eye contour so the lids cover it; red iris disk with a dark outer ring, a thin dark ring at 0.55 * radius, a black pupil at 0.25 * radius, three comma-shaped tomoe; the existing red halo stays around it. Spin speeds up through CHARGING and slows as the glow fades in VANISH.
- Changed 2026-12-08 (developer, after seeing it): the Sharingan is also there when reappearing. The face model runs in REAPPEAR too, and the glow comes back with the body: glow = 1 - vanish, 0 to 1 over the 2000 ms of REAPPEAR.

## M5: perfect the vanish (decided 2026-12-08)
Developer picked all four: body bursts into crows (M5a), genjutsu atmosphere (M5b), Mangekyō Sharingan (M5c), cleaner vanish (M5d). M5a first. Design: CPU dissolve map on the 256 px mask, Canvas2D composite kept (the GL plate layer is an option only if the front looks soft in a call).

### M5a: body bursts into crows
Decisions: edges inward with the eyes last; the front runs over s = 0 to 0.6 of the phase and each crow flies for 0.4 (SPAN 0.6 becomes 0.4, crows fly faster); feathers in VANISH only (about 300, falling 1500 ms into VANISHED); the frame border counts as person, so the torso is not eaten from below. REAPPEAR is the same played backward: the core comes back first, the edges last.

Slice 1, ragged front (`src/core/dissolve.ts`):
- `distanceInside(mask, width, height, out?)`: per pixel, the L1 distance in px to the nearest pixel with confidence < 0.5; 0 on those pixels; pixels outside the frame never count as background; Infinity when the mask has no background.
- `maxDepth(depth)`: the largest finite value, at least 1. The worker takes it from the first mask of each phase and keeps it (frozen scale), so the front speed does not jitter.
- `noiseField(width, height, rand)`: values in [0, 1), smooth blobs (value noise, cells of 8 px, bilinear), seeded once per phase, screen-anchored.
- `dissolveTimes(depth, scale, noise, out?)`: the time in [0, 1] each pixel leaves; deeper pixels later; depth >= scale gives the latest band; noise moves a pixel by at most 0.25.
- `dissolveAlpha(mask, times, s, out?)`: black RGBA pixels like `maskToAlpha`, alpha = round(confidence x f x 255), f the soft front at s: 0 everywhere at s = 0, full (round(confidence x 255)) at s >= 0.6, never decreasing as s grows, an edge pixel full before the centre.
- Worker: the plate is laid with that alpha instead of a uniform `globalAlpha = vanish`; depth recomputed every frame so the remaining body follows a moving person.
Slice 2: eyes last, `eyeGlow` drawn before the reveal so the plate covers the Sharingan.
- Changed 2026-12-08 (developer, after seeing a bias around the eyes): the eyes must go strictly last: the whole body, then the head, then around the eyes, then the eyes. With eyes found, the time comes from the distance to the nearest eye, not the depth: `eyeReach(depth, width, points)` = the largest distance from the nearest eye over person pixels (depth > 0), at least 1, frozen per phase like the scale; base = 1 - min(1, distance / reach); the noise weight shrinks to 0 at the eyes (weight 0.25 x (1 - base)), so an eye pixel's time is exactly 1. Without eyes it stays outline inward.
Slice 3: crow delays from the dissolve time of their start point, SPAN 0.4. `frontPassS(time)` = the s where the front is halfway through a pixel of that time (0.6 x (time + 0.05) / 1.1, at most 0.573), so the last crow lands by s = 0.973; `timeAt(times, width, height, point)` reads the time under a normalized point (clamped to the last pixel). `spawnCrows(..., delays?)` takes those delays and draws speed, size and phase only. `createDissolveLock()` locks the scale and the order (by the eyes, or outline inward) on the first frame of a phase that found the person (max depth > 1), and computes the eye reach only then, so the order never switches mid-phase. The face model tracks the eyes even at glow 0 (first frame of REAPPEAR); the last eyes seen are kept through VANISH, VANISHED and REAPPEAR in case the face is lost, and cleared on entering IDLE or CHARGING.
Slice 4: feathers (`src/core/feathers.ts`, same renderer and atlas), `sinceVanishMs` in `Effect`. `Effect.sinceVanishMs`: ms since VANISH began, through VANISH and VANISHED; null otherwise, and null in a VANISHED not entered through VANISH. `spawnFeathers(points, birthsMs, width, height, rand)`: 300 feathers on the first 300 crow birth points, born when the front passes them (front pass x 2500 ms), fall 60 to 120 px/s and size 10 to 18 px at 720p (scaled to the height), sway 8 to 24 px, tumbling up to 4 rad/s, one of two shapes. `featherFrame(feather, sinceVanishMs)`: hidden before birth and after 2500 ms (so the last ones fall about 1.4 s into VANISHED), opaque, fading over the last 40%, atlas cells 4 and 5; the renderer does not mirror feathers.

## Open questions
None. Remaining unknowns (Meet behaviour, frame crossing, fps) are retired by M0 and M1.

Licences, checked 2026-12-08: the hand-sign model (Kazuhito00/NARUTO-HandSignDetection) is MIT; its bundled font is not used. MediaPipe models (selfie segmenter, face landmarker) are cited as Apache-2.0 by their model cards per secondary sources; no official LICENSE file inside the .task bundle was found. Fine for this personal, unpublished extension; re-check the official model cards before any publication (publishing is on the escalation list anyway).

### M5c: Mangekyō Sharingan

Developer picks (2026-12-08): three-blade pinwheel, transformation at the end of the charge, red glow plus streaks at the moment of the vanish.

- `Effect.morph` (0 Sharingan, 1 Mangekyō): 0 for the first 600 ms of CHARGING, linear to 1 at 1000 ms; 1 in VANISH, VANISHED and REAPPEAR; 0 in IDLE.
- `Effect.flare`: 1 at the start of VANISH, linear to 0 at 300 ms; 0 everywhere else.
- `spinRate(glow, morph) = glow * (1 + 8 * morph * (1 - morph))`: the tomoe whirl up to 3x as they merge, normal speed before and after.
- `pinwheelBlades(x, y, r, angle)`: 3 closed outlines a third of a turn apart, rooted inside the pupil (radius ≤ 0.25 r), tip at 0.85 to 0.95 r, swept forward between 0.5 and π rad from the blade angle.
- Drawing (worker): the tomoe slide in toward the pupil and fade with `1 - morph` while the blades grow and fade in with `morph`; the flare is a red bloom about 4 r wide plus thin streaks across each eye, drawn additively and scaled by `flare`.

### M5b: genjutsu atmosphere

Developer picks (2026-12-08): red tint plus vignette, on from the charge through the vanish, shockwave ripple from between the eyes.

- `Effect.atmosphere`: ramps 0 to 1 over the 1000 ms charge, 1 to 0 over the 2500 ms vanish, 0 elsewhere (the empty room and the reappear look normal).
- Changed 2026-12-08 at the developer's request: the shockwave ripple is replaced by black-purple lightning from the eyes ("strike out, crackle, fade").
- `Effect.lightning`: progress 0 to 1 over the first 800 ms of VANISH, null elsewhere.
- `lightningOrigins(eyes, w, h)`: each tracked eye in px, kept 2% inside the frame, else the frame center. Fixed where the seal fired.
- `lightningBolts(origins, w, h, seed)`: 8 bolts split evenly between the origins, spread all around, each a jagged line from its origin to a frame edge with at least one fork leaving from one of its points, all inside the frame; deterministic per seed.
- `lightningFrame(p)` (p over 800 ms): reach 0 to 1 over the first 300 ms at full brightness; then a new strike (new seed) every 100 ms; brightness fades to 0 at 800 ms.
- Drawing (worker), after the plate composite and before the crows: colors pulled toward red with a `color` blend and a dark red vignette, then the bolts on top (a wide translucent purple glow under a thin near-black core, so the tint does not turn them red). Its cost is logged every 5 s as `atmosphere avg`.
- An aborted charge (CHARGING back to IDLE) drops the atmosphere in one frame, like the glow.

### M5d: cleaner vanish

Defaults (developer said "go" with no picks): steadier edges by smoothing the person mask over time, and the plate matched to the live camera's color and brightness.

- `smoothMask(prev, next, 0.5)`: a shrinking edge is eased, half the last mask and half the new one; a growing edge takes the new value at once (no half-visible strip ahead of a moving person); in place; a first mask or a new size starts from the new mask. Reset with the dissolve lock on each state change.
- `backgroundGain(frame, plate, confidence)`: at mask size, per-channel sum(live) / sum(plate) over background pixels (confidence < 0.2), clamped to 0.7-1.4, 1 for a black plate channel; null when under 5% of the pixels are background.
- `createGainTracker()`: starts at [1, 1, 1], moves a fifth of the way toward each measure, holds without one; reset on a new camera session or a new plate, kept across seals.
- `applyGain(src, gain, out?)`: RGB scaled, rounded and clamped, alpha kept.
- Worker: the live frame at mask size is the segmenter input canvas; the plate at mask size is cached. The full-size corrected plate is rebuilt when a channel moves more than 0.02 from the gain it was built with, at most every 250 ms, plus once without the limit on entering VANISHED, which then keeps it. The live frame is read from a separate small CPU canvas at most every 250 ms, so the segmenter input stays on the GPU.

### Fix 2026-12-08: outline left after the dissolve

Developer report: at the end of the vanish and the start of the reappear, the person's shape stays visible though transparent. Causes: (1) the plate alpha was the raw confidence times the front, so the soft mask edge (confidence 0.2 to 0.8, about 5 px at 1280 after upscaling the 256 px mask) kept the live person showing as an outline; (2) inside the shape the plate never matches the live room exactly (exposure, white balance, compression), and the switch to the full plate at the end of VANISH was abrupt.

- `dissolveAlpha`: coverage = clamp((confidence - 0.1) / 0.4), so 0.5 and up is fully covered once the front has passed; and the whole frame fades to the plate over s 0.75 to 1 (alpha = max(coverage x front, (s - 0.75) / 0.25)). Same formula in REAPPEAR, where s runs back from 1.
- `dilateMask(mask, w, h, out?)`: 3x3 max, applied to the mask fed to `dissolveAlpha` only (the distances, times and crow births keep the plain mask), so the plate also covers the hair fringe one mask pixel out.
- Follow-up (developer report, square edging): the steep 0.1 to 0.5 ramp made the 256 px mask's pixel steps show as a staircase once scaled 5x. `blurAlpha(rgba, w, h, out?)`: 5-tap binomial blur (1 4 6 4 1)/16 both ways on the alpha at mask size, edges clamped, after `dissolveAlpha`.

## M6: effect settings in the popup (2026-12-08)

Developer picks: sound on/off plus volume, crows and feathers on/off, genjutsu on/off, eyes style; a jutsu picker with settings stored per jutsu (one jutsu today); effect section below the capture block, debug at the bottom.

Stored shape (`chrome.storage.local`, key `settings`):
`{ debugOverlay: boolean, sound: { enabled: boolean, volume: number }, jutsu: "crowVanish", jutsus: { crowVanish: { crows: boolean, genjutsu: boolean, eyes: "mangekyo" | "sharingan" | "none" } } }`

- `readSettings(raw)`: defaults `debugOverlay` false, sound on at volume 1, jutsu `crowVanish`, crows on, genjutsu on, eyes `mangekyo` (today's effect). A field of the wrong type takes its default; volume is clamped to 0..1; an unknown jutsu id falls back to `crowVanish`. Old stored `{ debugOverlay: true }` keeps the overlay on.
- `applyJutsu(effect, cfg)`: genjutsu off gives atmosphere 0 and lightning null; eyes `sharingan` gives morph 0 and flare 0 (three tomoe, no Mangekyō, no flare); eyes `none` gives glow, morph and flare 0. The vanish, face, segmenter and sinceVanishMs fields never change.
- `cueVolume(sound)`: null when sound is off or the volume is 0 (no cue sent), else the volume. The cue message carries it and the page scales the crow sound or the sound file by it.
- Crows off: the worker draws no crows and no feathers; the vanish itself is unchanged.
- A new jutsu adds its id to `JUTSUS`, its block under `jutsus`, and its controls section in the popup.

## M7: shadow clones (2026-12-09)

Developer picks: the jutsu picker selects what the seal starts (same seal, same state flow); 2 clones, one each side; they appear in a smoke puff and stay until the seal is made again, then pop into smoke; each clone shows the person delayed; no empty-room photo needed; clones pulled in to fit the frame; a generated smoke poof sound (user files `sounds/clones.mp3`, `sounds/clonesPop.mp3` replace it); a blue chakra glow around the person during the charge.

Design (planner option A): the shared state machine and its timings stay; a clone controller sits beside `effectController`, so `Effect` and the crow vanish do not change. The worker latches the jutsu when an effect starts.

Core (`src/core/clones.ts`):
- `activeJutsu(latched, state, selected)`: `selected` in IDLE, else `latched` (a switch mid-effect waits for IDLE).
- `canStart(jutsu, hasPlate, segmenterReady)`: crowVanish needs the plate; shadowClones needs the segmenter. The state machine dep `hasPlate` becomes `canArm`.
- `createCloneController().update(state, tMs)` gives `{ segmenter, alpha, chakra, puffMs }`. IDLE: false, 0, 0, null. CHARGING: true, 0, elapsed / 1000 (to 1), null. VANISH: true; alpha 0 before 150 ms (SWAP_MS) then 1; chakra 1 - elapsed / 300 (to 0); puffMs elapsed while under 700 (PUFF_MS) else null. VANISHED: true, 1, 0, null. REAPPEAR: alpha 1 before 150 ms then 0; segmenter true while alpha is 1; chakra 0; puffMs as in VANISH.
- `personBox(mask, w, h)`: normalized box `{ x0, y0, x1, y1 }` of confidence >= 0.5, null when no pixel is.
- `cloneLayout(box, width, height)`: two transforms `{ dx, dy, scale, anchorX, anchorY }`, left then right. Body width bw = (x1 - x0) * width, centre cx, clone width cw = 0.85 * bw. Each side's offset is 1.2 * bw, cut down so at least 80% of the clone shows (right: width - cx - 0.3 * cw; left: cx - 0.3 * cw); a box inside the frame keeps both positive. x 0.9 to 1 gives -120 and +24.5. Scale 0.85 about (cx, height), dy = 0.04 * height. Box x 0.4 to 0.6 on 1000 x 500 gives dx -240 and +240; x 0.25 to 0.75 gives -372.5 and +372.5; x 0.6 to 0.9 gives -360 and +173.5. The worker freezes the layout on the first box of an effect.
- `pickDelayed(stamps, nowMs, delayMs)`: index of the newest stamp <= now - delay; the oldest when none is old enough; null when empty (NaN marks an empty slot). Delays 150 ms (left) and 300 ms (right).
- `cutoutAlpha(mask, out?)`: black RGBA, alpha clamp((m - 0.3) / 0.4): 0.3 gives 0, 0.5 gives 128, 0.7 gives 255. Tighter than the plate's, so clones carry no fringe of room.

Core (`src/core/smoke.ts`): `SMOKE_FRAME = 6` (new atlas cell), `PUFF_MS = 700`, `spawnPuff(cx, cy, radius, rand)` gives 24 particles, `puffFrame(p, ageMs)` gives a `CrowFrame` or null outside 0 <= age < 700: it moves out from the centre, grows, fades in fast and out to under 0.1 by 650 ms.

Sound: cues `clones` and `clonesPop` (sent on entering VANISH and REAPPEAR with the clones latched); `crowSoundPlan` gives one low noise burst of 0.35 s for each.

Settings: `JUTSUS` gains `{ id: "shadowClones", label: "Shadow clones" }`; `jutsus.shadowClones = { chakra: boolean }`, default true. Popup block with a "Chakra glow" toggle.

## M8: lightning blade (2026-12-09)

Developer picks: the hand is tracked (MediaPipe hand landmarker, a new model file fetched with a checksum; the library is already a dependency); it stays until the seal again (same flow as the clones); extras: blue light on the face, darkened room, sparks.

- Jutsu id `lightningBlade`, label "Lightning blade". `jutsus.lightningBlade = { dim, faceLight, sparks }`, all booleans, default true. Popup block with three toggles.
- `canStart(jutsu, ready)` with `ready = { plate, segmenter, hands }`: crowVanish needs the plate, shadowClones the segmenter, lightningBlade the hand model. (Signature changed from three positional booleans.)
- `createBladeController().update(state, tMs)` gives `{ hands, power, dim }`. IDLE: false, 0, 0. CHARGING: true, 0.4 x elapsed / 1000 (to 0.4), elapsed / 1000 (to 1). VANISH: true, 0.4 to 1 over the first 300 ms, 1. VANISHED: true, 1, 1. REAPPEAR: power and dim 1 to 0 over 400 ms; hands true while power > 0.
- `bladeAnchor(hands, width, height)`: hands are lists of 21 normalized landmarks; picks the raised hand (palm centre highest, palm centre = mean of landmarks 0, 5, 9, 13, 17); gives `{ x, y, r }` in px with r = distance wrist (0) to middle knuckle (9); null with no hand.
- `createAnchorSmoother()`: `update(anchor | null, tMs)` eases 0.5 of the way to each new anchor, the first taken as is; a lost hand keeps the last anchor for 300 ms, then null; `reset()`.
- `handArcs(anchor, seed)`: 6 jagged arcs, each 7 points from the centre to a length of 1.5 r to 3 r at a seeded angle; same seed, same arcs. The worker re-seeds every 50 ms.
- `spawnSparks(anchor, count, rand)` and `sparkFrame(spark, ageMs)`: sparks fly out from the anchor and fall under gravity; `{ x, y, alpha }`, null outside 0 <= age < 600 ms.
- Sound: cue `blade` on entering VANISH (1.5 s of crackle: 30 short high noise bursts, kind `crackle`), cue `bladeEnd` on entering REAPPEAR (one 0.4 s crackle). Files `sounds/blade.mp3`, `sounds/bladeEnd.mp3` replace them.
- Drawing order: the frame dimmed (navy at 0.45 x dim), the face light (blue radial light from the hand, screen, 0.35 x power, radius 6 r), the arcs (white core lines with a blue glow), the core (white to blue radial, radius 1.2 r x power), then the sparks.
- Review notes (accepted): REAPPEAR keeps its 2 s for every jutsu, so after the blade fades (400 ms) the seal is ignored for about 1.6 s. A hand landmarker that throws is closed for the worker's life (like the face landmarker); the debug overlay shows `model off` then.

## Local sound (2026-12-09)

The jutsu sounds go into the mic only, so the user never heard them. Developer pick: a "Hear it myself" toggle in the popup's Sound section, on by default, at the call volume.

- `sound.monitor: boolean`, default true; a stored value of the wrong type takes the default.
- The cue message carries `monitor`. The page plays the cue on its speakers through the first mic mix only (Meet holds two mixes; playing locally in both would double it), at the same volume as the call.
- Off, or sound off: nothing plays locally.
- Local playback follows the speaker picked in Meet (the `sinkId` of Meet's audio elements, set on the mix's AudioContext). With the mic off in Meet there is no mix, so nothing plays locally; the popup hint says so.

## Matched local volume (2026-12-09)

The developer wants the local copy at the level the call hears ("a little gap is ok, do at best"). Both copies leave at the same digital level, but Meet processes the mic it sends (its own noise cancellation and level control run on the raw mic stream our mix feeds), so the call can get the effect quieter or louder.

- The page records Meet's RTCPeerConnections (constructor proxied, behaviour unchanged). Over each locally played cue it measures `sent` = the RMS level of the outbound audio `media-source`, from the `totalAudioEnergy` / `totalSamplesDuration` deltas between the cue's start and end (the loudest connection wins), and `effect` = the RMS of the effect bus (analyser windows read every 50 ms over the same span). Both mixes play the same sound plan, so either one's level stands for what is sent.
- `matchGain(sent, effect, prev)`: effect below 0.01 (nothing measurable) or sent below 0.001 (muted mic): `prev` unchanged. Otherwise the new gain = 0.5 prev + 0.5 (sent / effect), clamped to [0.1, 1]. Capped at 1: the call never gets the effect louder than it leaves the mix, and a higher ratio means voice or the local copy leaking into the mic; the cap also stops that leak from feeding back.
- Revised after review (2026-12-09): the first version compared 100 ms samples of `audioLevel` with instant analyser peaks, unaligned in time, with different random plans per mix, and allowed gains up to 2.
- The local copy plays at volume x gain; the gain starts at 1 and adapts after each cue (in memory, per page). The console logs it after each cue.
- Not covered: the listener's own speaker volume, and any processing on Meet's servers.

## M9 Recorded gestures (2026-12-09)

Decisions (developer):
- Crow vanish keeps the seal (Tiger sign) until its own gesture is recorded (v0.0.20, owner decision 2026-12-09): a recording replaces the seal, which then neither starts nor ends anything. Shadow clones and lightning blade each fire from a gesture the developer records (clones: both hands, index and middle crossed; chidori: hands clasped, fingers interlocked).
- A gesture picks and fires its jutsu. The popup jutsu picker is removed: a jutsu without a recording cannot fire.
- During an effect, any gesture (a recorded one or the seal) ends it.
- When a recorded gesture and the seal match at once, the recorded gesture wins.

Design (planner report, option A):
- Popup "Record gesture" per recorded jutsu sends `{type: "gestureRecord", jutsu}` along the plate path (popup `ask` to engine.ts to worker), after a 3 s countdown shown in the popup (both hands are busy); the worker then captures for 2 s and replies, under a 4 s reply timeout. The button uses existing tokens, not the accent (one accent per screen).
- The worker collects HandLandmarker results for 2000 ms and keeps the frames with the majority hand count (a tie keeps two hands): at least 5 kept, else the reply is "no hands seen". The reply carries the kept count and the hand count. The seal is ignored while recording. It saves raw landmarks plus the frame aspect to IndexedDB (second key of the plate store) and loads them at start. Recording again replaces the jutsu's samples.
- Pure core `src/core/gesture.ts`:
  - `normalizePose(hands, aspect)`: x scaled by aspect, origin = mean of the palm centres (landmarks 0, 5, 9, 13, 17), scale = mean distance wrist to landmark 9; returns 42 values per hand, null with no hands. No rotation or handedness invariance (a gesture is held the way it was recorded).
  - `poseDistance(a, b)`: RMS over points, minimum over both hand orders for two hands; Infinity when the hand counts differ.
  - `createRecorder(durationMs, minSamples)`: collects samples, ends with the samples or "no hands seen".
- M9a (probe, no firing): core, record path, popup buttons, overlay lines: live hand count, each recording's hand count, the distance to each recording, the longest gap in the last 5 s where the live hand count differed from a recording's, and `hand avg` with the tracker on every frame. The developer reads them holding each pose, at rest, and with one hand raised as for the blade, to set the thresholds and the grace (above the longest gap and the IDLE throttle interval).
- M9b: detector with enter / hold / grace like the seal, gesture picks the jutsu, any gesture ends the effect, picker removed (the settings reader still accepts stored settings carrying `jutsu`), popup shows "not recorded" per jutsu, hand model throttled in IDLE only, never paused mid-effect.
- Zero-code check (developer, 2026-12-09): the clone cross does not read Tiger (no crow vanish); the clasp reads Rat, unsteadily, so the sign model is no fallback for chidori; `hand avg` 16 ms per frame on the draw thread at 30 fps. The debug overlay is now drawn mirrored to read in Meet's self view.
- M9a probe (developer, 2026-12-09): both recordings have 2 hands. Clone cross held: clones d 0.08, blade 0.75. Clasp held: blade 0.07, clones 0.74 (the tracker does see the interlocked fingers). At rest 0 hands, one raised hand 1 hand: both inf. Hand count gap while holding: 98 to 265 ms. Clone cross with the body leaning (pose tilted about 20 degrees): clones 0.77, blade 0.58, so `poseDistance` now aligns the rotation, up to 30 degrees either way (beyond that the pose counts as different).
- M9b thresholds from the probe: enter 0.25, hold 0.35, grace 500 ms (above the 265 ms gap plus the 100 ms IDLE throttle). After a recording the pose must be released before anything arms; a candidate that changes during the arm hold restarts it.
