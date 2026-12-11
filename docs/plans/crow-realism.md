# Crow realism and global effect quality

## Question
Feedback from a user: the crows of the crow vanish are too small and do not look real. Make them bigger and bird-like. Second question: is there a global way to raise the quality and realism of every effect?

## Constraints
- 30 fps at 1280x720, 33 ms a frame. The hand model takes about 17 ms (12 to 26), so drawing has about 8 to 16 ms. Each jutsu has a lite mode above 8 ms of drawing (`worker.ts:3426-3442`).
- Main canvas is Canvas2D with `willReadFrequently` (`worker.ts:38`): CPU raster. Compositing the GL crow canvas with `drawImage` reads it back every frame.
- Crows are the only WebGL2 path (`src/engine/crowRenderer.ts`). Any new GL path returns null when WebGL2 is missing and the effect still runs.
- Every API must exist in Chrome and Firefox, or come with a fallback (CLAUDE.md).
- No new dependency without escalation (no three.js, regl).
- Sprites are procedural: no licence to check (`vanish-jutsu.md:36`). An image asset would change that decision and ship to the stores.
- `src/core/` stays pure and Node-tested; shaders are checked by hand in a call.
- Crow motion stays closed-form in `s` (REAPPEAR plays it backward). SPAN stays 0.4: `frontPassS(1)` = 0.573, so a crow must land by s = 0.973.
- No `crow avg` baseline is recorded; every perf figure below is an estimate until read in a call.

## Findings
Crows:
- Size 18 to 42 px at 720p, growing 0.6x to 1.2x, and the sprite fills about 81% of its quad: visible crow 9 to 41 px long. In a 320 px Meet tile (4x down) that is 2 to 10 px. A wing shape needs about 12 px there.
- Wingspan equals body length (56 vs 52 px in the 64 px cell). A real crow spans about 2x its length: the main reason it reads as a blob.
- Flat `#050505` fill, no sheen, no feather fingers, 64 px cells upscaled, no mipmaps.
- A crow moves 26 to 60 px a frame. The two trail copies sit 0.012 of `s` back (about one frame, 2500 ms VANISH): ghost birds, not motion blur.
- 4 frames x 6 flaps = 24 steps over about 30 frames: the flap strobes.

All effects:
- Segmentation mask is 256 wide (`worker.ts:124`), upscaled 5x: soft, haloed edges on every effect.
- No bloom: glow is gradients drawn `lighter`, which clips without a wide tail.
- No relighting: fire, bolts and red eyes never light the face or the room.
- No grain match: sprites are clean on a noisy, compressed camera feed.
- Fireball is a gradient disc plus 150 blob sprites (sticker look). Vortex warps a 384x216 grid upscaled 3.3x. Hologram and dust work on 256x144 canvases.

## Options
### Crows
- **A. Numbers only (1 day).** 600 crows in three tiers, sizes 48 to 240 px, atlas redrawn at 256 px cells with mipmaps. Bigger, but still a blob.
- **B. A plus a redrawn procedural atlas and motion (3 to 4 days).** 8 top-view flap frames with a 2x wingspan, five primary feathers, wing folded on the upstroke, fan tail, blue-black sheen baked in. 4 front-view frames for hero crows flying at the camera. Curved paths, takeoff ease, per-crow flap rate, hero glide. Same perf as A.
- **C. Sprite sheet asset or 3D mesh (5 to 8 days).** Sheet breaks the procedural decision and adds a licence row; a skinned mesh is 400+ untestable renderer lines, invisible at swarm size. Rejected.

### Global quality
- **G1. Canvas2D wins (2 to 3 days).** Relight: on fire, bolts and red eyes, tint the person through the mask (`source-atop`, `screen`) with the effect colour, scaled by distance. Grain: a pre-generated noise tile drawn over sprite layers at low alpha. Velocity-stretched sprites for crows, embers and sparks instead of trail copies. No architecture change.
- **G2. Shared GL post chain for emissive layers (4 to 6 days).** Draw fire, eyes, bolts and sparks into the existing GL canvas, run a dual-Kawase bloom (about 1 to 2 ms at 720p, estimate), composite once. Extends the GL path to new effects: a pattern deviation the earlier plans declined (`vortex-vanish.md:15`, `hologram-jutsu.md:38`, `dust-cube.md:32`).
- **G3. Whole composite in GL (2 weeks or more).** Frame, plate, mask, sprites in one shader chain: guided mask upsampling against full-res luma (fixes the halo everywhere), light wrap, bloom, grain, colour grade. Biggest gain, rewrites most of `worker.ts` drawing. Architecture change.

## Recommendation
Crows: option B. Global: G3, staged so each step ships and is checked in a call on its own. G1 and G2 would be thrown away on the way to G3.

## Decision
Developer, 2026-12-11:
- Crows: option B, hero peak 432 px kept, bank roll included (7th instance float).
- Global: G3, the whole composite in WebGL2, in four stages (below). This is the architecture change and pattern deviation the earlier plans declined; it is decided here. WebGL2 on the worker's OffscreenCanvas, not WebGPU (Chrome and Firefox support across OSes is not solid enough).
- Stage 1 (2026-12-11): design A; buffer exit by `gl.readPixels`; debug text under the sprites is fine; Firefox prints `transport: buffer` (developer), so both browsers in Meet take the readPixels exit. If `gl avg` in buffer mode blows the drawing budget, stop and rethink: no escape hatch C.
- Order: crows (B) first, on the current renderer, then G3 stage 1. Stage 1 absorbs the crow renderer into the compositor.

## G3 stages
1. **GL compositor owns the final frame.** One WebGL2 context on an OffscreenCanvas in the worker. The 2D canvas keeps drawing today's whole scene and is uploaded once a frame as the base texture; sprites draw on top in GL; the GL canvas is the output. Context loss or no WebGL2 falls back to the 2D canvas as output (spec below).
2. **Guided mask upsampling and light wrap.** The segmenter shares the compositor's GL context (`canvas` option of `ImageSegmenter.createFromOptions`, tasks-vision 1.3.0) and hands the mask as a texture (`MPMask.getAsWebGLTexture()`). A joint bilateral or guided filter upsamples the 256 px mask against full-res luma; a light wrap blends the blurred plate or background onto the person edge. The CPU mask readback stays only where pure code needs it (dissolve, crow sampling, plate match, `worker.ts:912`).
3. **Bloom and grain at the end of the chain.** Emissive layers (fire, eyes, bolts, sparks) go to their own target; dual-Kawase bloom (4 down, 4 up); a grain pass matched to the camera noise; one colour grade.
4. **Port effects one at a time**, largest gain first: fireball, lightning blade, hologram. Each port deletes its 2D path.

Rules for every stage: the maths stays in `src/core/` (timings, state machines, particle sims) and is Node-tested; shaders are dumb renderers checked by hand in a call. Each stage logs its GPU cost (`gl avg`) next to the existing timers.

## Spec (literals, G3 stage 1)
Code facts (verified):
- Frames arrive as a transferred VideoFrame or a `{buffer, init}` pixel buffer, picked by a probe at connect (`protocol.ts:11-13`, `engineClient.ts:44`, `worker.ts:3487-3491`). Meet in Chrome uses `buffer` (`vanish-jutsu.md:135`); Firefox also prints `buffer` (developer, 2026-12-11).
- Exit: frame mode `new VideoFrame(canvas)` (`worker.ts:3464`), buffer mode `ctx.getImageData` every frame (`worker.ts:3468`).
- Layers in order: camera (`:3245`), background picture (`:3331`), the latched effect (`:3332-3351`), GL sprites, debug text (`:3353`). Effects draw straight on the main ctx with backdrop blends (`color` `:584`, `screen` `:671`, `lighter` at `:591`, `:769`, `:1051` and more). There are no separate effect layers: splitting them is stage 4 work. Sprites (crows `:751`, smoke `:2659`) are always the effect's last draw.

Design A (chosen over camera texture plus effect layers, which breaks every backdrop blend):
- `src/engine/compositor.ts`: `createCompositor(onLost)` returns null without WebGL2, else `{ canvas, sprites(data, count), present(base, flipY): boolean }`. It absorbs `crowRenderer.ts` as it stands after crow option B (`CROW_FLOATS` 7); `crowRenderer.ts` is deleted.
- Base upload: `texImage2D(OffscreenCanvas)` of the 2D canvas, NEAREST, 1:1 viewport, opaque, `UNPACK_COLORSPACE_CONVERSION_WEBGL` NONE.
- `src/core/compositePlan.ts`: `compositePlan({ gl, sprites, transport })` returns `{ output: "gl" | "2d", layers: ("base" | "sprites")[], flipY: boolean }`.
- Exit, frame mode: `new VideoFrame(compositor.canvas, { timestamp })`, synchronous after the draw. Exit, buffer mode: `gl.readPixels` RGBA, scene drawn Y-flipped by a uniform so rows arrive top-down.
- Fallback: module-level `compositor`, created at CONNECT before `loadModels` (`:3561`). `present()` returns false on `gl.isContextLost()` and that frame leaves from the 2D canvas, which always holds a full frame (no black frame). `webglcontextlost` nulls it; `resetSession` retries (as `:341`). 2D mode draws no sprites, as today without WebGL2.
- Stage 2 readiness: the compositor exports `canvas` and rebinds program, VAO, textures, viewport, blend and pixelStore every frame, so MediaPipe can share the context.
- Worker changes: `drawSprites` (`:751`) and `renderPuffs` (`:2659`) call `compositor.sprites`; `ensureCrowRenderer` (`:648`) goes; `draw` ends with `present`; `reply` (`:3462`) picks the exit; `report` (`:3425`) adds `gl avg`; `glMs` joins both reset lists (`:326-337`, `:3446-3457`).
- Logs: `compositor ready`, `compositor: no WebGL2, 2D output, sprites off`, `compositor: WebGL context lost, 2D output`.
- Effort: 4 days, plus 1 if readback needs a PBO.
- Risk: buffer transport adds an upload (about 1 to 2 ms) and a synchronous readback (about 2 to 6 ms) every frame, estimates, for no visual gain in stage 1. Measure `gl avg` first.

## Spec (literals, G3 stage 2)
Decision, developer 2026-12-11: background matte in GL plus a CPU guided upsample for the cut-outs ("Matte + CPU upsample"). Under design A every effect blends on the 2D canvas, so GL owns the person-over-backdrop composite only on frames where nothing draws after the backdrop; the jutsus' own edges are fixed at their stage 4 port. No sharing of MediaPipe's GL context: coefficients come from the CPU mask (deviation from stage 2 as first written).

Measured 2026-12-11 in a Meet call, hologram on (part 1 as below, with floor, ceiling and edge-band skip): matte 9.8 ms a run over 60 warm runs (frame readback 3.5 ms, filter 6.3 ms) against a 4 ms budget; the hologram fell to 16 fps. The filter runs about 2.5x slower in the engine worker than in Node. Part 1 was removed (history on branch `feat/g3-stage2-mask`, commits 0b8b8f6 to 1364a29).

Decision, developer 2026-12-11: full GPU matte. The whole guided filter runs in the WebGL compositor (box sums in shaders on the mask, the matte at full res), first for the background picture with light wrap; the cut-outs take the GPU matte at each jutsu's stage 4 port. Spec below the part 1 record, after the planner's design.

GPU matte spec (planner 2026-12-11; developer chose: keep the 2D composite under GL, self-test at connect):
- When: IDLE (`overlay` false: state IDLE and the debug overlay off, the only IDLE draw after the backdrop), backdrop plan `person`, the compositor's matte ready and this frame's mask uploaded. `compositePlan({ gl, matte, backdrop, overlay, sprites, transport })` returns `base: "person"` then, `"scene"` otherwise.
- Inputs, uploaded from `drawBackdrop` before it draws: the 2D canvas while it still holds the raw camera (camera texture, replaces the base upload), the raw mask R32F, `segInput` RGBA8 (coarse guide), the picture once per change with mipmaps. The 2D composite then runs as today, so the 2D canvas always holds a full frame: a GL failure or loss sends today's coarse frame, never the room.
- Passes: P1 mask size to RGBA16F: p = clamp((raw - 0.3) / 0.4, 0, 1), 25 in-bounds taps of luma and p, means and variances in highp, out (a, b, floor, ceiling). P2 mask size to RGBA16F: in-bounds 5 x 5 mean of a and b, floor and ceiling carried. P3 full res: P2 sampled LINEAR, alpha = clamp(A I + B, floor, ceiling), person = mix(camera, picture blurred at LOD log2(wrapWidth), 0.25 alpha (1 - floor)), out = mix(picture, person, alpha). Sprites after.
- `wrapWidth(height)` = round(8 height / 720): 720 gives 8, 360 gives 4, 1080 gives 12.
- Gate: `EXT_color_buffer_float` or `EXT_color_buffer_half_float` and a complete RGBA16F framebuffer; else log `compositor: no float targets, coarse mask`. Self-test at connect against the Node oracle `guidedMask.ts` (alpha written as colour, wrap off): all-0 mask gives 0, all-1 gives 255, the 16 x 4 ramp within 3 / 255 of the oracle; pass logs `compositor matte ready`, failure logs `compositor matte self-test failed: max delta D` and turns the matte off only.
- Cost: `gl avg` must stay under 2 ms more than stage 1 (3.2 to 5 ms in Chrome).

Part 1 as it was built (kept for the maths: the GPU version must meet the same cases):
Part 1, CPU guided upsample (fast guided filter, He et al.):
- `src/core/guidedMask.ts`:
  - `lumaOf(rgba, out?)`: Float32 0..1, Rec. 601 (0.299, 0.587, 0.114).
  - `guidedCoefficients(mask, luma, width, height, radius = 2, eps = 0.001, out?)`: box means with edge-truncated windows; a = cov(I, p) / (var(I) + eps), b = mean(p) - a mean(I); returns box-averaged (A, B) plus a floor and a ceiling (with m the 3 x 3 mean of the mask, edges repeated: floor = clamp(2m - 1), ceiling = clamp(2m); a 3 x 3 min and max gave the same band with hard sides, which showed as a staircase on the shoulders in a call on 2026-12-11) interleaved, length 4 x width x height. The upsample holds alpha between the bilinear floor and ceiling: the matte only moves the edge band, never grows more than one mask pixel past the mask (review 2026-12-11: unbounded A let textured room show at 0.3 alpha 2 px out) nor opens holes inside it, and pixels outside the band skip the filter (measured in a call: 10.5 ms filter before the skip).
  - `guidedUpsample(coef, width, height, fineLuma, fineWidth, fineHeight, out?)`: A and B bilinear at fine pixel centres, alpha = A I + B; RGBA white with that alpha, clamped.
- Worker: fine luma from the frame at 640 x 360 (memoized per frame), coarse luma from `segInput`. The background picture cut-out and the clone, hologram and reaper cut-outs draw the 640 x 360 matte instead of the 256 px mask (backdrop drops its blur pass). Dissolve, vortex, chakra and hologram edge band stay on the mask.
- `matte avg` in `report`; above 4 ms a run (`MATTE_LITE_MS`) the session goes back to the 256 px mask: `matte over 4 ms a run: coarse mask`.

Part 2, GL background matte and light wrap: on frames where the plan is `person` and no jutsu draws, the compositor composites camera over backdrop with the coefficients as a texture (alpha = A I + B at full res) and wraps a blurred backdrop onto the edge. Specced after part 1 is measured in a call.

Tests (`test/guidedMask.test.ts`): white, black and pure green luma; mask all 0 gives alpha 0 and all 1 gives 255; flat luma 0.5 and flat mask 0.3 give A 0, B 0.3; a 16 x 4 mask ramp from 1 at column 3 to 0 at column 10 (plain crossing at 6.5) with a luma step at column 8 moves the 0.5 crossing between columns 7 and 8, with a jump over 0.3; 2 x 2 coefficients to 4 x 4 keep a flat field flat; a 1 x 1 mask works.

## Spec (literals, G3 stage 3)
Decision, developer 2026-12-11 (planner options): bloom from a half-res emissive 2D canvas ("Half-res glow canvas"), all emitters now except the hologram (its glow is inside `holoLayer`, wait for its port); fixed grain; grade matches blacks and whites of the synthetic layers to the camera, the picture included (this replaces "without colour matching" for the picture on GL frames). Stage 3 draws glow, grain and grade on synthetic pixels only: the camera person is never touched.

- Emissive canvas: a second OffscreenCanvas at `emissiveSize(w, h)` = (ceil(w / 2), ceil(h / 2)) (1280 x 720 gives 640 x 360), cleared opaque black at the start of each frame that draws into it, scaled 0.5. Emitters draw their source primitives into it as well as into the main ctx, from the same computed geometry (never a second call of a function that mutates state or draws randoms). Tapped: red eyes iris core, lightning bolts and blade core, fireball and its charge core, sparks, embers, dust cube edges and its white core, reaper soul band core and a small core spot. The eye core fades out over the first quarter of the vanish, since the bloom lies over the plate. Not tapped: existing halos (iris 3x, flare, charge glow gradients) and full-frame lights, so glow never stacks on clipped pixels. `shadowBlur` is not copied.
- Upload only on frames that drew into it (`emissive` flag, reset in `present()` beside `matteFrame`). Bloom: dual Kawase on RGBA8, 4 down to `bloomLevels(640, 360)` = 320 x 180, 160 x 90, 80 x 45, 40 x 23 (ceil halves), 4 up through the same targets, the last up pass added (ONE, ONE) to the default framebuffer times `BLOOM_STRENGTH` (1.0, tuned in a call). No scene FBO.
- `compositePlan` gains `emissive`: layers `["base", "bloom", "sprites"]` when gl and emissive (sprites hide the glow as they hide today's gradients), unchanged otherwise. 2D output: the 2D canvas keeps its own glows, no bloom.
- Grain: signed hash noise, uniform with sd `GRAIN_SD` = 2 / 255 (amplitude sd x sqrt 3), new seed each frame. Sprites: times their alpha. P3 picture: on the picture term before the mix. Bloom: times the bloom. Never on the camera.
- Grade: `levels(rgba)` over a 64 x 36 copy of `segInput`, read every 250 ms (the box filter pulls the percentiles in slightly, inside the clamps): a 256-bin luma histogram (Rec. 601), black = 2nd percentile, white = 98th, black clamped to [0, 0.2], white to [0.7, 1]; `smoothLevels(prev, next)` moves 10 % a frame. A synthetic colour c becomes black + c (white - black) in the sprite shader and the P3 picture term; the bloom, added light, only scales by (white - black) (a black offset would lift the whole frame). The picture is graded on matte frames only: on scene frames it is in the 2D base, so it shifts at IDLE to CHARGING like the edge. Without stats (no segmenter run yet) the identity (0, 1).
- Privacy: ordering A is kept: the 2D canvas holds the full frame, no camera pixel goes into the emissive texture. First bloom frame checked with `getError`; an error turns bloom off only and logs `compositor: bloom failed on the first frame, glow off`.
- Cost: `gl avg` under 5 ms on emissive frames in both browsers, unchanged on others.
- Tests (Node, `src/core/post.ts`, `test/post.test.ts`): `emissiveSize`, `bloomLevels`, `grainAmplitude`, `levels` (flat grey, black and white halves, clamps, empty), `smoothLevels`; `compositePlan` with `emissive`. In a call, both browsers: glow tails on eyes, blade and fireball, `gl avg`, context loss shows the 2D frame.

## Spec (literals, option B)
- `CROW_COUNT` 600 in three tiers by index, heroes last (drawn on top): 480 swarm 48 to 88 px, 100 mid 88 to 150 px, 20 hero 160 to 240 px at 720p, scaled by height.
- Growth: swarm and mid 0.6x to 1.2x over the flight; heroes 0.5x to 1.8x at speed 0.3 to 0.6 widths per flight.
- Flaps: 8 frames, 3 flaps per flight (24 steps), per-crow rate 2.5 to 3.5. Heroes use the 4 front-view frames and glide (hold one frame) from local 0.7.
- Path: per-crow turn -0.8 to 0.8 rad along a circular arc; takeoff speed eases from 0.5x to 1.5x. Turn 0 gives today's straight line.
- Trail: step 0.004 of `s`, alphas 0.5 and 0.25; none for heroes.
- Atlas: 4x4 grid of 256 px cells (1024x1024, under the WebGL2 guaranteed 2048), 16 px gutters, mipmaps, `TEXTURE_MAX_LEVEL` 4, `LINEAR_MIPMAP_LINEAR`. Cells: crow top 0 to 7, crow front 8 to 11, feathers 12 and 13, smoke 14.
- Sprite: wingspan 2x body length, five primary feather fingers, colours `#05060a` to `#1b2233`.
- Bank roll: an instance float 7 (`CROW_FLOATS` 7), roll 0.75 x turn (proportional to the arc's curvature, constant over the flight), at most 0.6 rad; heroes (front view), feathers and smoke puffs write 0.
- Feathers 300, unchanged sizes; only their cell numbers move. Smoke (also used by clones, substitution, fireball) moves to cell 14.
- `crowLite` like `fireLite`: above 8 ms of `crow avg`, drop the mid tier trail and halve the swarm.

## Test plan
- `test/crows.test.ts` (RED first):
  - `spawnCrows` on 600 points: rand 0 gives sizes 48, 88, 160 per tier; rand 1 gives 88, 150, 240; halved at 360p.
  - `crowFrame`: swarm size 60 at local 0.5 gives 54; hero size 200 at local 0.5 gives 230; frame 4 at local 0.5 (8 frames, 3 flaps, rate 3); hero frames 8 to 11, held from local 0.7; turn 0 equals the straight line.
  - `crowTrail`: copies at s - 0.004 and s - 0.008; one frame for a hero.
- New pure functions under `src/core/`: `wingPose(frame)` (span 1 at frame 0, at most 0.7 on upstroke frames), `crowOutline(pose)` (points inside the gutter, span-to-body ratio 2), `atlasCell(index, columns)` (`atlasCell(9, 4)` gives column 1, row 2).
- Updated pins: tests on size 18 and 21, growth 0.9, 4 frames x 6 flaps, the three trail tests, feather cells 4 and 5, smoke cell 6.
- By hand in a Meet call: `crow avg` before and after, at 1280x720 and in a 320 px tile; 30 fps held.
- `crowFrame` roll: 0 for turn 0, sign follows the turn, at most 0.6 rad.
- `test/compositePlan.test.ts` (RED first): gl false gives output `2d`, layers `["base"]`; gl true with 0 sprites gives `gl`, `["base"]`; 5 sprites gives `["base", "sprites"]`; transport `buffer` gives flipY true, `frame` false. No existing test references `crowRenderer`.
- G3 stage 1 identity check: before deleting the old renderer, a temporary log compares `readPixels` with `ctx.getImageData` on the same frame and prints the max delta (expected 0 off sprites, 1 to 2 LSB on sprite pixels), in Chrome (`--use-file-for-fake-video-capture` for a fixed frame) and Firefox. Force a loss with `WEBGL_lose_context`.
- G3 stage 1: by hand in Chrome and Firefox, the composited frame matches today's 2D output on a fixed frame (screenshot diff); forcing a context loss falls back to the 2D path without a black frame.
- G3 stages 2 and 3: pure parameters (bloom levels, grain amplitude, wrap width at a frame size) tested under Node; the look and `gl avg` checked in a call.

## Open questions
None.
