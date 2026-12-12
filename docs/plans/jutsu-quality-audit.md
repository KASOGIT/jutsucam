# Jutsu quality audit

## Question
For each of the 9 jutsus: what looks fake today, and what to change, ordered against the G3 roadmap in `docs/plans/crow-realism.md` (stage 1 GL compositor, 2 guided mask + light wrap, 3 bloom + grain + grade, 4 port effects).

## Constraints
- 33 ms frame at 1280x720, hand model about 17 ms, so 8 to 16 ms for drawing. Every jutsu has a lite mode above 8 ms.
- Main ctx is CPU Canvas2D (`willReadFrequently`). Glow today is `lighter` gradients and `shadowBlur`; there is no bloom.
- Segmentation mask is 256 px wide, upscaled about 5x: soft, haloed edges on every cut-out.
- Any browser API must exist in Chrome and Firefox.
- Pure maths stays in `src/core/` with tests.

## Findings
Common to all jutsus, fixed once by G3:
- Haloed person edges (crow dissolve, clones, hologram, dust void, vortex): G3-s2.
- Clipped glow with no tail (eyes, lightning, fireball, blade core, cube, soul, flames): G3-s3 bloom.
- Clean synthetic layers on a noisy feed (plate, log, oni): G3-s3 grain.
- Nothing relights the person (fireball, blade, genjutsu, reaper soul): G3-s2 light wrap, plus a per-effect light term at s4.

Per jutsu, worst first. Timings are audit estimates, not measured.

### Crow vanish
1. Dissolve edge: flat alpha cut on a 5x upscaled mask, no ember edge, hard seam against the plate.
2. Plate match: one gain per channel, stepped every 250 ms, no grain.
3. Genjutsu: flat red `color` blend plus vignette, lightning as 3 flat strokes.
4. Sharingan: flat disc, no specular or wet look.
5. Feathers: 10 to 18 px, constant fall speed, no flip.

### Substitution
1. The log looks pasted: fixed left-lit gradient, no contact shadow, no tint to the room.
2. Smoke is 24 identical stamps per puff, and the plate cut can show the silhouette for a frame.
3. Landing has no dust, squash or overshoot. Reappear removes the log at once, with no lift-off.

### Shadow clones
1. Clones are pose-identical delayed echoes with the same light and no shadow.
2. Hard cut-out edge with room-colour halo.
3. Aura is one blurred silhouette with no wisps or motion.
4. Clones pop in with a hard alpha step at 150 ms. Layout freezes at VANISH, so the clones do not follow the person.

### Lightning blade
1. No blade shape: an omnidirectional starburst of 6 straight-ish polylines, reseeded every 50 ms, so it jumps rather than crawls.
2. The dim darkens the person too (full-frame fill, worker.ts:573), and the light blob sits on the hand, not the face.
3. Sparks are 4 px squares, the core a plain gradient.

### Fireball
1. Sticker: opaque symmetric gradient disc (worker.ts:2901) plus 150 identical blobs; no turbulence, no hot-to-cool shape. Lite drops all flames, leaving a bare disc.
2. No orange cast on the face, hands or room during flight or burst.
3. Camera burst and smoke are flat full-frame rects. Embers are 4 px squares.

### Dust cube
1. The void is a flat dark blob on a 160x90 grid stretched 8x: no crumbling rim.
2. 600 motes are identical 3 px squares, not coloured by the person.
3. The cube is an unlit wireframe; faces at 0.06 to 0.12 alpha are invisible, no fresnel or refraction.
4. Shards are flat polygons, the flash a white rect.

### Hologram
1. Static: no scanlines, flicker, sweep or glitch, so it reads as a green filter.
2. Soft blocky edge, constant-seed spike band (same pattern every frame).
3. Flat interior, uniform darkening, cheap HSL rainbow.
4. Returns without drawing on a frame with no mask (worker.ts:1112), so it can flicker off.

### Vortex vanish
1. The warp is a JS per-pixel loop on a 384x216 grid with nearest sampling, upscaled 3.3x: stair-stepped, shimmering, blurry mid-effect. It is also the most expensive draw.
2. Wind ribbons and ink are flat grey vector shapes.
3. The person is sucked into a black dot with no glow or streaks; the mask loses detail through the grid.

### Reaper seal
1. The oni, the main character, is flat near-monochrome vector art: no shading, texture or rim.
2. Hands are flat strips with no joints.
3. Teal night is a uniform multiply with no vignette and no light from the soul or flames.
4. The soul stream is a clean helix.

## Options
- A. Canvas2D polish now on every jutsu, G3 after.
- B. G3 stages 1 to 3 first, then per-jutsu work.
- C. Split each improvement by whether G3 would throw it away: do now only what survives G3 (shape, motion, timing, sprites, controller fixes), and leave all glow, light and edge work to G3.

## Recommendation
C. A spends days on `lighter` gradients and blur hacks that G3-s3 bloom replaces (crow-realism.md already rejected G1 for that reason). B leaves visible flaws that have nothing to do with rendering (blade shape, log shadow, clone fade) waiting weeks behind the compositor.

## Decision
2026-12-11, developer:
- Go jutsu by jutsu, each one taken through every stage before the next ("full improvement"), not in waves across all jutsus.
- G3 stages 1 to 3 are shared infrastructure (one compositor, one mask path, one bloom), so they are built once first, then each jutsu gets its full slice.
- Bugs are fixed inside the slice of the jutsu they touch.
- Crow vanish heroes get back-view frames for REAPPEAR.

## Plan
### Step 0: G3 stages 1 to 3 (as specced in crow-realism.md)
Compositor, guided mask upsampling and light wrap, bloom, grain and grade. Every jutsu picks up cleaner edges and real glow here.

### Step 1 onward: one full slice per jutsu
Each slice: the Canvas2D-free shape, motion and timing fixes, its bugs, then its stage 4 port to GL, deleting the 2D path. Order follows the port order, the biggest visible gain first.

1. **Fireball**
   - Flame tongues: blobs rise and shift from white to red over their life.
   - Lite keeps a third of the blobs.
   - Camera burst gets a shockwave ring.
   - Embers become velocity-stretched streaks.
   - fBm shader ball with a light term on the person.
   - Bug: `fireMs` counts the charge, burst and puffs.
2. **Vortex vanish**
   - The warp moves into a fragment shader at full res with bilinear sampling. It frees an estimated 4 to 8 ms.
   - The spiral mask is drawn at full size over the warp.
   - Shaded wind ribbons, and a glowing core with radial streaks.
3. **Lightning blade**
   - Forward-biased bolt: midpoint displacement, sub-branches, a tapered width, and persistence between reseeds.
   - The dim spares the person.
   - The face light centres on the face landmarks.
   - Sparks become streaks.
   - Bolts in GL with bloom.
   - Bug: the REAPPEAR fade ends early.
4. **Crow vanish**
   - Ember edge on the dissolve.
   - Plate grade per region.
   - Relit genjutsu and lightning.
   - Sharingan specular.
   - Feather flip and a larger feather tier.
   - Hero back-view frames for REAPPEAR: 4 atlas cells and a shader branch.
   - Bug: stale `matchedAtMs`.
5. **Hologram**
   - Scanlines, a sweep band, line glitches and flicker.
   - Animated edge seed.
   - Projection shader: fresnel rim and chromatic split.
   - Bug: no draw on a frame with no mask.
6. **Dust cube**
   - Motes coloured from the person's pixels, with size variance and stretch.
   - 6 shards per edge.
   - Fresnel glass with refraction.
   - Full-res noise-threshold void with a crumbling rim.
   - Bug: `dustMs` dilution.
7. **Substitution**
   - Contact shadow and landing dust.
   - Log tinted by the room.
   - Lift-off on REAPPEAR.
   - Varied smoke, and no silhouette frame at the cut.
   - Bugs: no plate means no swap; the sprite rebuilds on 1 px jitter.
8. **Reaper seal**
   - Oni shading, rim and texture.
   - Jointed hands.
   - Turbulent soul stream.
   - Noise-warped veil.
   - Soul and flame light on the person.
9. **Shadow clones**
   - Fade-in, a tone shift per clone, and a contact shadow.
   - Two-pass aura with wisps.
   - Relight and grade in GL.

### Spec (literals, fireball slice)
Decision, developer 2026-12-11: straight to the GPU fireball ("GPU shader fireball"), one jutsu at a time with a check in Meet after each.

- Fire layer: the compositor draws instanced fire quads after the base, before the bloom and the sprites (layers `["base", "fire", "bloom", "sprites"]`, "fire" only with GL and at least one fire instance or light). Per instance (`FIRE_FLOATS` = 6): x, y, r (px, y down), alpha, kind, progress. Kinds: 0 ball, 1 burst (progress hollows and cools it), 2 shockwave ring, 3 smoke (full frame). Premultiplied output, blend ONE, ONE_MINUS_SRC_ALPHA, graded and grained like the sprites.
- Ball shader: domain-warped fBm (4 octaves of value noise) scrolling upward at 1.8 radii a second, so tongues rise; the top half of the ball is stretched 1.35x upward. Temperature from the centre out plus noise maps through `FIRE_RAMP`: 0 deep red (0.25, 0.03, 0), 0.35 red-orange (0.9, 0.25, 0.02), 0.6 orange (1, 0.55, 0.1), 0.8 yellow (1, 0.85, 0.4), 1 white (1, 0.98, 0.9). `fireColor(T)` is the Node oracle, clamped to [0, 1]; the shader is built from the same stops.
- Light on the person and room: one light per frame from the biggest ball, `fireLight(ball, alpha, height)` = { x, y, radius: 4 r, intensity: 0.6 alpha min(1, r / (0.1 height)) }, drawn first in the fire layer as dst + dst * colour (255, 150, 60)/255 * intensity * (1 - d / radius)^2 (blend DST_COLOR, ONE): it tints what is there instead of washing it out.
- Jet: `streamBalls(mouth, ball, n)` gives n = 12 balls from the mouth to the jet ball, radius 0.3 mouth.r at the mouth to 0.5 ball.r at the end, centres on the straight line (the shader supplies the flicker).
- Burst (side cast) and the camera burst: a burst instance plus a ring, `shockRing(centre, p)` = { r: centre.r (0.5 + 1.5 p), alpha: (1 - p)^2 }. The camera burst's ring is centred with r = 0.4 diag; the full-frame flash rect goes, the light term takes its place at intensity 0.6 (1 - p).
- Smoke (REAPPEAR, camera cast): one smoke instance over the frame, alpha 0.35 smoke, replacing the flat rect.
- Embers: streaks from `emberFrame` at age - 60 ms (clamped to 0) to the ember, 2 px wide, tapped into the glow.
- Glow: each ball taps a core disc of 0.45 r into the emissive canvas (as today).
- Without GL (no WebGL2 or a lost context): the old gradient body and core only, no flames; the 150 blobs, the stream blobs and fire lite are deleted.
- Bug: `fireActive(step)` (charge > 0, or jet > 0 and burst < 1, or smoke > 0, or a puff running) decides which frames count in `fireMs`.

### Spec (literals, vortex slice)
Same pattern as the fireball (developer 2026-12-11: GPU port per jutsu, checked in Meet after each).

- Vortex layer: one full-screen GL pass after the base, before the fire, bloom and sprites (layers `[..., "base", "vortex", ...]`, only with GL and a vortex frame that has a warp or an overlay). It replaces the 384 x 216 JS warp grid, the lite grid and its lite switch.
- Inputs: the room (the matched plate, uploaded when its canvas or match changes; black without a plate), the person (a full-size canvas: the camera, the cut-out mask drawn over it with `destination-in`, the spiral mask drawn at full size on top, uploaded each warp frame), and the overlay (a full-size transparent canvas with the ink lines, wind ribbons and the Sharingan dot, premultiplied, graded and grained). All sampled bilinear at full resolution.
- Maths, mirrored in the shader from `src/core/vortex.ts`: the person through `twirl(p, pivot, personR, personTurn, pinch)` and `ribbonAlpha`, the room through `roomSwirl(p, c, R, turn, waveTurn, waveK, phase)` = rotate about c by (turn + waveTurn sin(r waveK - phase)) (1 - r / R)^2 for r < R, else p; the room's pale bands as today. A sample outside the frame is transparent.
- `vortexParams(step, tMs, width, height)` with diag = hypot(width, height): roomR 0.75 diag, roomTurn 4.5 swirl, roomAlpha min(1, 4 swirl), waveK 2 pi / (0.08 diag), wavePhase 0.006 tMs, waveTurn 0.25 swirl, waveLight 0.28 swirl, personR 1.5 diag, personTurn 4 pi twist, pinch 0.97 twist, shade 1 - 0.85 dark, ribbons, core = dot.
- Output: overlay over (person over room) times plate, blended ONE, ONE_MINUS_SRC_ALPHA on the base (which already holds the plate at `plate`, as today).
- Core: while `core` > 0, pale red streaks (1, 0.8, 0.75) run inward to the eye between 0.3 and 4 dot radii (dot radius = 0.85 x 1.7 x pivot radius), added light, plus a glow tap of 0.5 dot radius.
- Wind ribbons: shaded, not flat: a radial gradient from the pivot (darker inside, lighter at the rim) and a faint light stroke on each ribbon's outer edge.
- Without GL: the plate only; the person goes under it as it fades in, and the overlay draws on the 2D canvas.

### Spec (literals, blade slice)
- Bolts (`src/core/boltShape.ts`): 5 slots, each a bolt living 200 ms, slot i offset by i x 40 ms. Slot age = (t + 40i) mod 200, seed = base + i + 5 x cycle: a bolt keeps its shape for its whole life, and only one slot reseeds at a time, so the blade crawls instead of jumping.
- A bolt runs from the anchor along the forward direction turned by up to +/-1.0 rad, length r x (2 + 2 x rand) x (0.5 + 0.5 x power). Midpoint displacement, 4 levels (17 points): each new midpoint moves across its segment by up to +/-0.22 x the segment's straight length (L / 2^level). First point is the anchor, last point is the unmoved tip.
- Width tapers linearly from 0.07 x r at the hand to 0.3 of that at the tip. Up to 2 branches leave from main points 4 to 12, turned 0.4 to 0.9 rad to either side, 0.35 of the main length, 3 levels (9 points), starting at half the main width there and tapering the same way.
- Life: the bolt grows from the hand over the first 30% (reach = age / 60, capped at 1), alpha 1 until then, then falls linearly to 0 at 200 ms.
- Forward: from the face centre to the anchor, normalised; straight up when no face is known or the two coincide. The face is read while the blade is lit, whether the face light setting is on or not.
- GL layer "bolt" (after fire, before bloom): instanced segment quads (x0, y0, x1, y1, width, alpha, caps), additive. Profile: white core exp(-(d/w)^2 x 4), blue (0.35, 0.6, 1) halo 0.5 x exp(-d / (2.5w)), quad padded by 10w; each joint split along its bisector so every pixel belongs to one segment, round caps at a polyline's ends. Additive light is not graded (a black lift would show the quads). Forks grow with the main bolt, reaching their tips with its tip. Sparks go into the same layer as streaks: 1.5 px wide, from their position 30 ms ago to now (`sparkTail`). The white cores still tap `glow()` for the bloom. Without GL: the same segments stroked on 2D.
- Dim spares the person: the dim fill has the person mask cut out at 80%. Face light (`faceLight`): on the face centre from the face model (throttled to one run per 100 ms), radius 1.6 x face radius, intensity 0.5 x power x clamp(1 - d / (10 r), 0, 1) with d the anchor to face distance; screen-blended and kept to the person mask. No face: no face light.
- Throw (developer request 2026-12-11: point and hold, spark burst plus bolt strike), only while the blade is fully lit (VANISHED, power 1):
  - Pointing (`pointingDir`, `src/core/bladeThrow.ts`): the index is out (tip 8 farther from the wrist than its pip 6 by 15%) and at least 2 of middle, ring and pinky are curled (tip closer to the wrist than its pip). Direction: knuckle 5 to tip 8 in canvas pixels, normalised. Any hand counts, but only while the hands are parted (not clasped, no held seal).
  - Charge (`createThrowCharge`): pointing held for 1500 ms throws (charge = held / 1500); a gap up to 150 ms keeps the charge, a longer one drops it; 1000 ms cooldown after a throw, then it charges again even if still pointing. The throw goes along the eased direction (each reading pulls it 30% of the way), normalised. While charging (charge above 0), the bolts lean along the last pointing direction, kept through gaps, and the core grows by up to 50%.
  - Strike (`strikeBolt`, `strikeLife` in `src/core/boltShape.ts`): one bolt from the anchor to the frame edge along the throw (unmoved tip on the edge, at least 4 r long), 6 levels (65 points), the same roughness, width 0.12 r tapering to 0.3 of it, up to 4 forks from points 8 to 56, 0.25 of the length, 4 levels, turned 0.3 to 0.8 rad, half the width there. Grows over 80 ms, alpha 1 until 150 ms, then linear to 0 at 500 ms. Same GL bolt layer.
  - Burst (`throwSparks`): 24 sparks within +/-0.35 rad of the throw, speed (r / 100) x (0.6 to 1.2) px per ms, as streaks with the other sparks.
- Bug: the anchor smoother keeps its last anchor during REAPPEAR (`update(anchor, t, hold)` with hold true never drops it), so the fade runs to its end.

### Spec (literals, crow vanish slice)
- Reveal pass (GL, layer "reveal" right on the base): plate, frame and mask meet in one full-screen shader, for "blend" and "plate" alike, so the grade does not jump at the switch. The 2D reveal, tint and lightning stay only as the fallback without the compositor.
  - Front (`revealFront(s)` in `src/core/dissolve.ts`): front = s / 0.6 x 1.1, whole = clamp((s - 0.75) / 0.25), the same as `dissolveAlpha`, so the crows timed by `frontPassS` stay in step. The constants are exported and read by the shader.
  - Mask upload (`revealBytes(times, mask, out)`): RGBA8 at mask size, R = round(time x 255), G = round(cover x 255) with cover = clamp((mask - 0.1) / 0.4), B = 0, A = 255, from the dilated mask. Sampled bilinear at full res, with full-res value noise (+/-0.02 in time) so the edge breaks finer than a mask pixel.
  - Ember edge (`emberAt(f, cover)`): e = 0.55 x cover x 4f(1 - f), with f the front fraction clamp((front - time) / 0.1): 0 on either side of the soft band, 0.55 in its middle (toned down from 1 after the first Meet test, 2026-12-11), times (1 - whole) so it fades as the plate takes the whole frame. Colour stops (`EMBER`): 0 (0.35, 0.02, 0), 0.5 (1, 0.35, 0.05), 1 (1, 0.85, 0.5), added to the mix as e x colour. The same band at mask res goes into `glow()` so it blooms.
- Plate grade per region (`src/core/plateMatch.ts`): `backgroundGainGrid` splits the frame into 4 columns x 3 rows; each cell takes its own per-channel ratio over its background pixels (confidence < 0.2), clamped 0.7 to 1.4; a cell under 5% background takes the whole-frame gain; null when the whole frame is under 5%. `createGainGrid` eases each cell 20% toward each measure. The shader interpolates the 12 gains bilinearly between cell centres (clamped at the edges), and eases the shown grid toward the tracker every frame with k = 1 - exp(-dt / 150 ms), so the plate never steps. Grain (the post amplitude) goes on the plate where it shows; no levels grade on it (it is a camera image). A background picture stays ungraded.
- Bug, stale gain: a new VANISH (crow path) starts the trackers afresh with `begin()`: the next measure is taken whole instead of eased from the last vanish's light, and is read at once.
- Genjutsu, relit (`genjutsuGrade` in `src/core/dissolve.ts`, read by the shader): lum = 0.299 r + 0.587 g + 0.114 b; red = lum x (1.25, 0.18, 0.12); c = mix(c, red, 0.7 a); then c x (1 - 0.85 a x smoothstep(0.35, 1, d)), d the distance to the centre over the half diagonal. Applied in the reveal pass after the plate, so the whole frame is tinted. The pass runs whenever the plate shows or atmosphere > 0.
- Lightning (`lightningBolts` unchanged) moves to the GL bolt layer with a palette per instance (float 7): 0 blade (white core, blue halo, additive, unchanged), 1 genjutsu (purple (0.5, 0.15, 1) halo emitted, near-black (0.05, 0, 0.09) core that occludes). Blend ONE, ONE_MINUS_SRC_ALPHA, with alpha 0 for the blade, so the blade look is unchanged. Core width 0.004 x height.
- Sharingan specular (`irisSpecular(eye)` in `src/core/sharingan.ts`): a main highlight at (x - 0.35 r, y - 0.4 r), radii 0.2 r x 0.13 r, alpha 0.75 x eye alpha, and a small one at (x + 0.3 r, y + 0.35 r), radii 0.08 r x 0.06 r, alpha 0.35 x eye alpha. Fixed to the eye (light from above), drawn over the tomoe, inside the lid clip.
- Feathers (`src/core/feathers.ts`): fall with drag, y = y0 + fall x (a - 0.35 (1 - e^(-a / 0.35))), a in s; an outward pop x += pop x 0.35 (1 - e^(-a / 0.35)), pop +/-(40 to 100) px/s at 720. Flip: roll = flip0 + flipRate x a, flip0 in [0, 2 PI), flipRate +/-(3 to 7) rad/s (the sprite squashes its width by cos(roll)). Every sixth feather (index 5, 11, ...) is large: 26 to 38 px at 720, falling at 0.6 of its drawn speed, swaying 1.5x.
- Hero back view (REAPPEAR): the atlas goes to 5 columns (1280 px); cells 15 to 18 hold 4 back-view frames (`crowBackOutline`: the front wings, a fanned tail below the body, no beak). A hero played backward uses frames 15 to 18 (glide on 16 from local 0.7) at heading 0, upright with no mirror. Cells 0 to 14 keep their numbers.

### Spec (literals, hologram slice)
Decision, developer 2026-12-11: subtle motion ("Subtle motion"): faint scanlines, a soft sweep every 4 s, one thin line glitch every few seconds, no flicker, and an edge that morphs slowly instead of twitching. The quiet, hollow look stays.

- Hologram pass (GL, layer "holo" right after "reveal", before "vortex"): one opaque full-screen pass that reads the scene (unit 0, the camera or the backdrop composite), the mask bytes (unit 2) and a full-size overlay (unit 1, premultiplied: clouds and eyes). It forces the scene base, like the reveal.
- Mask upload (`holoBytes(conf, bandA, bandB, out)` in `src/core/hologram.ts`): RGBA8 at mask size, R = round(conf x 255), G = round(bandA x 255), B = round(bandB x 255), A = 255, with bandA and bandB from `edgeBand` at the two seeds of `edgeMorph`. Sampled bilinear at full res: inside a = smoothstep(0.4, 0.6, conf), so the silhouette edge is cut at full res, not from a 5x upscaled canvas.
- Edge morph (`edgeMorph(tMs)`): seedA = floor(t / 1500), seedB = seedA + 1, k = smoothstep of the fraction (x^2 (3 - 2x)); band = mix(bandA, bandB, k). The spikes reshape over 1.5 s and never jump.
- Constants (`HOLO`): dim 0.6 toward (14, 18, 50)/255, trace 0.15 (camera inside the silhouette), green (60, 255, 140)/255 tint 0.12, colour 0.4 fading in from 0.3 of the person box to its bottom, scan 0.1 with a period of height / 240, sweep 0.12 with width 0.04 of the height, rim 0.5 reaching 0.006 of the height.
- Per pixel, level L: room = mix(scene, dim colour, 0.6 L). Body = black, mixed toward the camera by 0.15, toward green by 0.12, toward `holoRainbow(u)` by 0.4 x fade (u across the person box, fade over its height as above); body x (1 - 0.1 (0.5 + 0.5 sin(2 pi y / period))) scanlines; + green x 0.12 exp(-((v - sweep) / 0.04)^2) sweep; + green x 0.5 x rim, rim = a x clamp(2.5 (1 - b)), b the mean conf of 4 taps 0.006 x height away (fresnel-like inner glow). Edge light (chromatic split, shift = width / 320): green x band(p - shift) + rainbow x band(p + shift). Layer alpha = min(1, a + max of the two bands); out = room (1 - L alpha) + L (body a + edge light), plus grain on the layer. Then the overlay x a x L over it.
- Rainbow (`holoRainbow(u)`, u clamped to [0, 1]): c_i = 0.8 (0.5 + 0.5 cos(2 pi (0.83 u - phi_i))), phi = (0, 1/3, 2/3): red (0.8, 0.2, 0.2) at 0, green (0.2, 0.8, 0.2) at u = 1 / (3 x 0.83), toward magenta at 1. It replaces the 7-stop HSL gradient.
- Sweep (`holoSweep(tMs)`): band centre v = -0.2 + 1.4 x (t mod 4000) / 4000, as a share of the frame height, top to bottom.
- Glitch (`holoGlitch(tMs, width, height)`): cycle = floor(t / 2600); on only for the first 120 ms of a cycle, else null. From `mulberry32(cycle)`: y = (0.15 + 0.75 r1) height, h = 0.012 height, dx = (r2 < 0.5 ? -1 : 1)(0.01 + 0.01 r3) width. Rows in [y, y + h) read the hologram (mask, bands, camera trace, overlay) at x - dx; the room does not move.
- Glow: the mixed edge band, green, goes into `glow()` at mask size with alpha 0.6 L, so it blooms.
- Without GL: the dim, the silhouette with the trace and the green tint, the clouds, the green edge and the eyes on 2D. The rainbow tint, the split edge, their canvases and the lite mode are deleted; `holoMs` stays.
- Bug: a frame where the segmenter gives no mask draws with the last mask instead of skipping the hologram (manual repro: the hologram blinks off on a dropped mask; logic in the worker).

### Spec (literals, dust cube slice)
Same pattern (GPU port, checked in Meet). The look of the dust cube decisions in `docs/plans/dust-cube.md` stays: white glass with pale pink edges, a white core, a dark void, the room fading in, the shatter on recast.

- Dust pass (GL, layer "dust" right on the base, after "holo", before "vortex"): one opaque full-screen pass that reads the scene (unit 0), the room plate (unit 1, the matched plate, uploaded when it changes), the void mask (unit 2, grid size) and a full-size overlay (unit 3, premultiplied: motes, the core, the orbit arcs and sparkles, the boom puffs, the shards). It forces the scene base. It runs on every frame the cube, void, room, shatter or flash shows; the 2D canvas then draws none of them.
- Void mask (`voidBytes(times, out)` in `src/core/dustCube.ts`): RGBA8 at grid size, R = round(min(1, time) x 255), G = 255 inside the cube (time finite) else 0, B = 0, A = 255.
- Per pixel, under(q) (the frame below the glass at q): c = scene(q); inside: time = R + 0.06 (vnoise(q / 3) - 0.5), front = s x 1.08, f = clamp((front - time) / 0.08); c = mix(c, VOID, f x void); the crumbling rim c += pale x 0.6 x 4f(1 - f) x void where vnoise(q / 2.5) > 0.45; then c = mix(c, plate(q), room) with a plate.
- Glass (inside the cube's convex hull, glass alpha a, centre and half side r): refraction reads under(centre + (p - centre)(1 - 0.1 a)), tinted toward the face colour by 0.08 a, plus fresnel: halo colour x 0.35 a x exp(-d / (0.15 r)), d the distance to the hull's border. Outside the hull, under(p). Then the overlay over it, then the flash: c + 0.7 x flash, white.
- Colours (`GLASS`): core (1, 1, 1), halo (1, 0.67, 0.82), face (1, 240/255, 248/255), void (6, 6, 14)/255, pale (240, 232, 238)/255, refract 0.1, tint 0.08, fresnel 0.35, fresnelReach 0.15.
- Edges: the cube's 12 edges go to the GL bolt layer with palette 2 (glass): white core, pink halo (`GLASS.halo`), additive (alpha 0), width as today (clamp(0.03 r, 1.5, 4)). The pink `shadowBlur` glow goes. The edges still tap `glow()`.
- Motes: each mote takes the colour under it when the cube lands (`moteColor(pixels, width, height, mote)`: the RGB of its grid cell from the frame at grid size, mixed 0.3 toward pale, 0 to 1). Size: a new rand after vy, size = 0.6 + 1.2 rand (times the base max(2, width / 400)). Drawn as a streak from its position 40 ms earlier (clamped at its age 0) to now, round caps.
- Shards: `SHARDS_PER_EDGE` = 6 (from 3).
- Bug, dustMs dilution (`dustBusy(step, moteClockMs)`): only frames that draw motes, the orbit, the boom, the shards or a flash count in `dustMs`: cube > 0, or boom in (0, 1), or the motes still flying (void > 0 and the mote clock under DUST_MS + MOTE_MS), or shatter in (0, 1), or flash > 0. A frame holding the void or the room alone does not count.
- Without GL: the grid void, the plate, the faint faces and stroked edges (no `shadowBlur`), the core, orbit, boom, shards and flash, and the motes as coloured squares on 2D.

### Spec (literals, substitution slice)
Same pattern (GPU port, checked in Meet). Decisions 2026-12-11, developer: GL pass lit by the room; the log hops up into the smoke on REAPPEAR; a plate that stops fitting mid-effect keeps the documented path (live frame, no log) with a log line.

- The cut: `SWAP_MS` 150 to 60 (the smoke is densest at 56 ms, when its fade-in ends), in VANISH (hidden from 60 ms) and REAPPEAR (shown from 60 ms). Changed requirement: the frame at the cut showed the silhouette through 62 % smoke.
- Smoke: `PuffParticle` gains `roll`, drawn last in `spawnPuff`: 0.7 x rand (the sprite flattens to cos(roll) of its height), returned by `puffFrame`. Changed requirement: puffs were identical round stamps.
- Squash (`logSquash(tMs)`, VANISH time): from 550 to 700 ms, k = 1 - (t - 550) / 150, sx = 1 + 0.06k, sy = 1 - 0.12k, about the base centre; else (1, 1). At 550 (1.06, 0.88), 625 (1.03, 0.94), 549 and 700 (1, 1).
- Lift-off (`logLift(tMs)`, REAPPEAR time): from 0 to 450 ms, u = t / 450, dy = -0.15 (1 - (1 - u)^2), angle = -8u degrees, alpha = 1 - u; null before 0 and from 450. At 225: (-0.1125, -4, 0.5). It plays over the plate, then over the live frame after the cut.
- Contact shadow (`logShadow(dy)`): lift = clamp(-dy / 0.6, 0, 1), alpha = 0.5 (1 - 0.7 lift), scale = 1 - 0.4 lift. dy 0: (0.5, 1); -0.3: (0.325, 0.8); -0.6 and beyond: (0.15, 0.6). A soft ellipse on the floor at the base centre (it does not follow dy; its alpha also scales with the lift alpha, so it fades with the log), half axes 0.8 w x scale and 0.14 w x scale, darkening alpha x (1 - smoothstep(0.3, 1, d)), d the ellipse distance.
- Room light (`logLight(pixels, pw, ph, rect)`, the plate at small size, rect in 0 to 1): two bands of the log's size, left [x - w, x) and right [x + w, x + 2w), rows [y, y + h), cells by centre, clipped to the frame. Luminance Rec. 709. mean = the mean colour of both bands' cells pooled (a band clipped by the frame weighs less), lum its luminance; tint_c = clamp(1 + 0.5 (mean_c / lum - 1), 0, 1.5); level = clamp(2 lum, 0.5, 1.2); key = (lumRight - lumLeft) / (lumRight + lumLeft), 0 when both are 0. An empty band takes the other's values; both empty, or lum 0: tint (1, 1, 1), level 1, key 0 (level 0.5 when lum is 0 and the bands are not empty). Read once at the swap.
- Landing dust (`landingDust(rect, rand)`): 12 smoke particles, 6 left (s = -1) then 6 right (s = 1): x0 = cx + 0.3 s w, y0 = the base, vx = s w (0.8 + 0.8 r1), vy = -w (0.1 + 0.2 r2), size = w (0.3 + 0.2 r3), spin = 2 (r4 - 0.5), heading = 2 pi r5, roll 1. Spawned at 550 ms of VANISH and played with `puffFrame` from there.
- GL pass (layer "log" after "dust", before "vortex", blended over either base, so the guided matte of a background picture keeps the person through the lift-off; changed after review, it first forced the scene base): the shadow, then the log, its albedo a fixed 144 x 320 texture (premultiplied) placed by the pose (dy, angle about the base centre, squash, lift alpha). Cylinder shading: n = (2u - 1, 0, sqrt(1 - (2u - 1)^2)), L = normalize(key, 0, 1), light = tint x level x (0.45 + 0.7 max(0, n.L)); out = premultiplied albedo x light x alpha with alpha 1 - (1 - shadow)(1 - a alpha), blended ONE, ONE_MINUS_SRC_ALPHA, graded and grained like the sprites. Constants `LOG_LIGHT` = { ambient 0.45, diffuse 0.7, shadow 0.5, shadowRx 0.8, shadowRy 0.14 }.
- Bug, sprite rebuilt on 1 px jitter: the log sprite is drawn once at 144 x 320 (flat albedo for GL, the left-lit one for 2D) and scaled, never rebuilt. Engine only: checked by reading, no Node test.
- Without GL: plate, left-lit sprite with the pose, squash and lift alpha, the shadow as a 2D ellipse; no dust (2D has no sprites).
- No plate mid-effect: live frame, no log, one line `substitution: no room photo fits, live frame` per cast.

### Spec (literals, reaper slice)
GPU port, checked in Meet. Decisions 2026-12-11, developer: the oni redrawn as shader shapes; the soul stream as turbulent wisps on the bolt layer; the night as a grade with a vignette and the soul and flame light on the room and the person; jointed arms. Built in four steps, each with its own RED and GREEN: night pass, wisps, arms, oni.

Colours (`REAPER` in `src/core/reaper.ts`, 0 to 1): night [150, 215, 215] / 255 multiplied at mood, lift [5, 15, 35] / 255 added at 0.3 mood; soul [40, 120, 255] / 255; stream core [200, 235, 255] / 255; flame [230, 160, 210] / 255; vignette 0.45.

**1. Night pass, layering, lights.**
- Plan: input `reaper: "off" | "night" | "oni"`, layer "reaper" after "log", before "vortex". "oni" forces the scene base (the reaper draws the person itself); "night" keeps either base, so the background picture's GPU matte survives the charge.
- Worker in GL: the 2D canvas holds the room only once the oni shows (the frame, or the plate when the body fades), the person cut-out (greyed by drain, never night-graded in 2D) goes to a full-size person texture, and the soul cut-out, puffs, hands and flames to a full-size front overlay. No `nightMood` on the 2D canvas or the person in GL.
- Pass order, all blended, no scene read: (a) the night on the base: multiply by mix(1, night, mood) x (1 - 0.3 mood) x vignette, vignette = 1 - 0.45 mood smoothstep(0.4, 1, r), r the distance from the frame centre over the half diagonal; then add lift x 0.3 mood; then the lights: dst x (1 + light). (b) the oni (step 4). (c) the person texture, premultiplied, at body alpha, through the same night and lights in its shader. (d) the front overlay, premultiplied, not graded; then the soul (cut-out, halo, puffs) from its own overlay, added as light (review fix: over-blended it hid what was behind it). The beads go on the props overlay in GL, out of the night grade.
- Lights (`reaperLights(step, anchors, soul, width)`): soul light at the soul point, radius 3 hw (hw = HOOD_WIDTH x height of the spectre), strength 0.6 glow, colour soul, falloff (1 - d / r)^2; flame light in two edge bands, strength 0.35 flames, colour flame, k = 1 - smoothstep(0, 0.25 width, distance to the nearer side). Light = soul term + flame term per channel. Zero strength when glow or flames is 0.
- 2D fallback: today's `nightMood`, oni, hands, soul and flames, gated by `glReveal()` per frame.

**2. Wisps.** `noise1(x)`: smooth 1D value noise in [-1, 1], hashed at integers, smoothstep between them. `wispStrands(from, to, hw, tMs, n)`: n strands of 13 points (12 segments); point k, u = k / 12: lerp(from, to, u) + normal x 0.3 hw sin(pi u) noise1(7.3 s + 3 u - 0.0015 tMs), s the strand index; the ends are exact; ends that meet give every point there. GL: palette 3 bolts (core stream core, halo soul, added, tested before the glass branch), width 0.05 hw, alpha 0.9 glow, joints cut along the bisector like the blade; n = 5, lite 3; the core strand also taps `glow()`. The clock is per cast (`reaperT0`). 2D: the same points stroked. The double helix is deleted.

**3. Arms.** `armJoints(shoulder, target, upper, fore, bend)`: two-bone IK; reachable: |shoulder - elbow| = upper, |elbow - wrist| = fore, wrist = target, the elbow on the bend side (sign of the cross product of shoulder to target with shoulder to elbow = bend); too far: straight toward the target, wrist at upper + fore; too near (closer than |upper - fore|): straight, wrist at |upper - fore|. Each hand: shoulder = today's `from`, target = lerp(from, grab, reach), upper = fore = 0.55 |grab - from|, bend alternating by hand. `handGrip(reach, soul)` = 1 once soul > 0, else clamp((reach - 0.8) / 0.2, 0, 1); finger joint angles grip x [0.5, 0.7, 0.6] rad. Drawn in 2D (upper arm, forearm, palm, three-joint fingers ending in claws) on the front overlay in GL: the arms are not shaded by the oni shader (decided with this plan: the shader oni draws the oni only).

**4. Oni.** In head units (hw) about the head, in `src/core/reaper.ts`, baked into the GLSL: `ONI_FACE` (24-point closed outline from today's face curves: top -0.85, chin 1.3, half width up to 0.62, symmetric), `ONI_HORN` (right horn outline, mirrored), eyes, mouth and fangs as today, `veilCorners(veil, sway)` and `hairStrand(i, n, tMs)` (today's formulas, moved). Uniforms: the head, hw, ghost alpha, veil spread, sway, the soul point and glow, the time. Shading: the face and horns as domes from their outline distance (height sqrt of the distance in, over 0.4 hw), lit by a cold key from above and the front plus a soul-blue rim (glow), a 4-octave noise skin; hair strands shaded across their width; the veil 0.7 to 0.25 alpha from top to bottom, its edge warped by noise (0.15 hw), noise folds. Graded with the camera levels and grained; a bounding box early-out; lite: 16 strands, 2 noise octaves. The 2D oni stays as the fallback. Its held props (sash blade, the claws at the veil corners) are drawn in 2D on a props overlay, composited over the oni and under the person (decided while building: they stay 2D).

**5. Placement and arms, after the first Meet test (2026-12-12, developer).** The soul went into the oni's head, the oni filled a quarter of the frame on a close webcam, and the arms came from a ring around the chest. Decisions: beside, higher, capped; the soul into the veil belly; the arms from the oni.
- `reaperAnchors`: spectre height min(1.4 box height, 0.6 frame height), hw = 0.17 of it. The head beside the person as before (x unchanged), raised: y = chin - 1.6 face heights (without a face: the box top), held at 1 hw from the top. The belly (`veil`, where the soul goes and comes back from) 2.2 hw below the head, held 1 hw above the frame bottom.
- `armShoulders(hood, hw, lite)`: four arms from inside the veil, in hw about the head: shoulders (-0.9, 1.6), (0.9, 1.6), veil sides (-1.4, 2.5), (1.4, 2.5); lite keeps the shoulders. Each reaches from there to its grab point (the soul offset by 0.35 of the root's x and 0.3 of (root y - 2 hw)); the arm stretches as it reaches (upper = fore = 0.55 x reach x |grab - root|, replacing the fixed 0.55 |grab - from| that folded the arms into diamonds), the elbow out on the root's own side (bend = +1 for roots left of the hood, -1 right; review 2026-12-12: a bend by reach direction flipped the elbow in one frame as the soul passed under a shoulder), sagging below the line on an inward reach.
- Third Meet test: the person stayed opaque through the whole pull and the veil only shut after the soul had faded. VANISH now: body = 1 - ramp(e - 1200, 1000) (see-through during the drain, gone by 2200); veil = min(ghost, 1 - ramp(e - 1700, 400)) (closes around the soul as it arrives at 1900); a new step field `held` = min(ramp(e - 1900, 300), leave fade): the soul lit through the closed veil, in the oni shader, a soul-blue glow around the belly (gaussian of 1.1 hw, pulsing 0.85 to 1) that also thickens the cloth there. REAPPEAR: held = min(ghost, 1 - ramp(e - 400, 400)), out as the veil opens.
- The soul cut-out shrank only by its fixed 0.7, held by its chest: on a close webcam its head still landed on the oni's (second Meet test). `reaperAnchors` also returns `top`, the head top (chin - 1 face height, or the box top); `soulScale(soul, chestY, top, hw)` = lerp(0.7, min(0.7, 0.9 hw / (chestY - top)), clamp(soul)), so at the belly its head sits 0.9 hw above its chest, under the oni's chin.
- The soul cut-out: its core pass at 0.35 alpha (was 0.85, it blew out to white), its lower quarter faded out so the cut at the frame bottom does not show.

**Follow-up 2026-12-12 (user picks: arm to each corner, draped cloak).** `veilTopEdge(ax, out, up)` = neck 1.5 + (up - 1.5) u + 0.8 sin(pi u), u = smoothstep(0.8, out, ax): the top edge hangs from the neck to each held corner and sags 0.8 hw between them (was a flat line reading as a white band). Folds fan from each held corner (cos(14 x angle from the corner), one fold per 0.45 rad, fading over 3 hw), the cloth darkens 15% toward the hem and under the top edge. `cornerArm(head, hw, corner, side)`: from the shoulder (side 0.9, 1.6) hw, bones 0.55 of the reach each, elbow raised (bend -side), wrist on the corner, drawn as the soul arms with grip 1; replaces the floating corner claws.

**Follow-up 2026-12-12 (bead chains).** The gold bead chains ran the full height of the frame. `beadChain(k, veil)`: chain k (3, 2 in lite) is slung across the cloak with ends at |x| = (0.9 + 0.7 k) min(1, 0.85 out / 2.3) hw (review 2026-12-12: a plain clamp put chains 1 and 2 on one point with the veil shut), 0.15 hw under `veilTopEdge`, sagging 0.5 + 0.35 k hw, swaying 0.15 hw; drawn with the oni props (GL overlay or 2D), alpha 0.85 x step.beads.

**Follow-up 2026-12-12 (context loss).** On a GL reaper frame the 2D canvas holds only the room, so a compositor failure at present showed the empty room for that frame. `drawReaper` now leaves a 2D fallback that `present` runs whenever the frame ends on 2D output (loss event before present, failed present or a throw): the night on the room, the 2D oni with its props, the person under the same night at body alpha, the front overlay, then the soul glow added as light. The soul stream bolts are skipped on that one frame. Worker glue, checked by hand (no Node harness).

### Spec (literals, clones slice)
Decisions, developer 2026-12-12: "Smoke reveal", "Tone + soft shadow", "Flame wisps", "Follow smoothly".
- GL path (compositor with the matte ready): a ring of 12 RGBA8 full-size targets, allocated at the cast and freed by `resetClones`. Each frame the clones layer fits the guided matte (P1, P2, untouched) on this frame's camera, raw mask and guide, and writes the person (camera x matte alpha, premultiplied, the alpha expression shared with P3) into the next slot, mipmapped. The clones read the slots `pickDelayed` picks (150 ms, 300 ms). Without the matte (no float targets, failed self-test, context lost) the 2D path below runs.
- Layer "clones", right after the base, over either base. Order: far shadow, far clone, near shadow, near clone, the aura (additive), the live person again from this frame's slot, then the charm overlays.
- `CloneStep` = { segmenter, alpha, pop, chakra, puffMs }. VANISH: alpha = ramp(e - 150, 300) (the reveal, under the 700 ms puff), pop = 1 + 0.05 sin(pi alpha), chakra 1 to 0 over 300 ms. VANISHED: alpha 1, pop 1. REAPPEAR: alpha = 1 - ramp(e, 300), segmenter on while alpha > 0. Replaces the hard 150 ms step (requirement change).
- Reveal: `revealAlpha(d, n, reveal)` = smoothstep(0, 0.15, 2.0 reveal - d - 0.3 n), d the distance from the clone's box centre in half box sizes, n value noise in [0, 1]: from the centre out, a noisy edge; nothing at reveal 0, the whole box at 1. Scaled by `pop` about the clone's foot anchor.
- Tone (`CLONE_TONE`, near clone first): c' = ((c - 0.5) x 0.9 + 0.5) x gain, gain [0.95, 0.98, 1.06] (cooler) and [1.06, 1.0, 0.94] (warmer). No grade or grain: they are camera pixels.
- Shadow (`cloneShadow(dx, width, height)`): the clone's alpha offset outward by 0.025 frame widths (sign of dx) and down 0.015 heights, read at mip `CLONE_SHADOW.lod` 3, multiplied in at `CLONE_SHADOW.alpha` 0.35, drawn before its clone.
- Follow: `followLayout(prev, target, dtMs)` eases dx, dy, anchorX, anchorY toward `cloneLayout(current box)` by 1 - exp(-dt / 250) (frame-rate independent); scale from target; prev null gives target; held when nobody is seen.
- Aura: the live mask as bytes (R8, mipmapped); a rim (mask at mip 1 minus mask) plus flame tongues: the mask read at mip 2 at p displaced down by 0.12 frame heights x fbm(p x 6 - (0, t x 0.0012)), outside the silhouette, fading with height; blue (70, 170, 255) or the charm pink, white at the rim. Its rim also goes into `glow()` for the bloom.
- Charm: tint mixed into the clones at 0.35 as a uniform; clouds on an overlay under the live person, hearts on one over it.
- 2D fallback: today's drawing, with alpha as a plain fade and the followed layout.

### Spec (literals, charm slice, 2026-12-12)
Developer 2026-12-12: charm mode was left on the 2D overlays; rework it like the other jutsus. Flaws: a flat pink film on the clones, clouds as three knitted stripes, flat sticker hearts. Look choices below are mine, to be confirmed in a real call.
- Clones: `charmGrade(rgb)` replaces the 0.35 flat tint: a ramp on luma (plum [0.10, 0.02, 0.08] at 0, rose [0.90, 0.48, 0.62] at 0.5, cream [1, 0.94, 0.95] at 1) mixed at 0.6 with the toned pixel, so blacks stay dark and highlights stay light. A pink rim light on the silhouette's edge, inside the clone.
- Clouds: one shader pass over the clones and under the live person, in place of the overlay. `cloudCover(u, v)`, u the distance from the clone's centre in clone widths, v the share of its height from the top: 0 for v <= 0.56 (the chin is at 0.51, the face stays clear), 1 from v 0.85, fading out sideways from |u| 0.55 to 1.1. Two banks of round puffs drift at different speeds, lit from above, rose in their shade. They rise with the reveal. The clouds and hearts use `charmBox`: the box top never above the head's at the cast, or a raised hand lifts the clouds over the faces (review 2026-12-12).
- Hearts: SDF hearts shaded as glossy domes, one quad each. Life 1800 ms: pops to 1.2x by 150 ms, settles by 300 ms, rises 3 sizes, sways and turns, then over its last 300 ms swells and bursts into a ring of sparks. About 40% (`back`) are drawn behind the live person, at 0.75 of the size. One every 250 ms, as before, 0.11 to 0.22 clone widths wide (0.15 to 0.30 read oversized once shaded).
- Clouds and hearts are graded and grained (stage 3). Bursts feed the bloom, except `back` ones: the bloom is added over the person.
- 2D fallback: the old tint, bands and flat hearts, with the new heart motion.

### Bugs found in passing (confirm each with a failing test before fixing)
- Hologram stops drawing on a frame with no mask (worker.ts:1112); reaper reuses the last mask. Confirmed by reading.
- Substitution with no plate plays the puffs over the live person and never swaps (worker.ts:2697). Kept as the documented failure path, with a log line (decision 2026-12-11).
- `logSprite` rebuilds on every 1 px box change (logSprite.ts:61).
- Fireball: `fireMs` only counts the flight, so charge, burst and puffs never trigger lite.
- Dust cube: `dustMs` counts cheap frames too, so lite kicks in late.
- Blade: REAPPEAR fade can end early when the anchor smoother returns null (core/blade.ts:44).
- Crow path does not reset `matchedAtMs`, so the first reveal may use a stale gain.

## Test plan
- Each slice change that has maths (bolt shape, flame colour over life, drop shadow scale, fade-in alpha, mote colour pick, feather squash) gets a spec in `test/` first, with values from this plan.
- Drawing is checked by hand in a real call, with `[jutsucam]` timing lines for the jutsu's draw average before and after; no jutsu may move from under 8 ms to over it.
- Bugs: one failing test each where the logic lives in `src/core/`, else a manual repro noted in the commit.

## Open questions
None.
