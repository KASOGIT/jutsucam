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

## Plan
### Wave 1: survives G3, Canvas2D now (about 6 to 8 days)
| Jutsu | Change | Files | Effort | Cost |
|---|---|---|---|---|
| Lightning blade | Forward-biased bolt: midpoint displacement, 2 to 3 sub-branches, tapered width, partial persistence between reseeds | core/blade.ts, worker.ts drawArcs | 0.5 d | 1 to 2 ms |
| Lightning blade | Dim spares the person (redraw cut-out over the dim when a mask exists, else current dim); face light centred on face landmarks | worker.ts:573-594 | 0.5 d | under 1 ms |
| Fireball | Flame tongues: blobs rise and shift white to red over life; lite keeps a third of the blobs instead of none | core/fireball.ts, worker.ts drawFlames | 0.5 d | same count |
| Fireball | Camera burst as radial gradient plus shockwave ring; embers as velocity-stretched round sprites | worker.ts:2798, 2880 | 0.5 d | under 0.5 ms |
| Substitution | Contact shadow scaled by drop height; landing dust puff; log tinted by the room gain; lift-off on reappear | worker.ts drawLogAt, core/substitution.ts, logSprite.ts | 1 d | under 1 ms |
| Shadow clones | 120 ms fade-in, per-clone slight desaturate and darken, contact shadow | core/clones.ts, worker.ts drawClones | 0.5 d | under 1 ms |
| Dust cube | Motes coloured from the person's pixels, size variance, velocity stretch; 6 shards per edge | core/dustCube.ts, worker.ts drawMotes, drawShards | 0.5 d | negligible |
| Hologram | Scanlines, moving sweep band, line-offset glitch, flicker; animated edge seed | core/hologram.ts, worker.ts drawHologram | 0.5 d | under 1 ms |
| Vortex | Draw the spiral mask at full size over the warp once twist is under 0.3 | worker.ts drawVortex | 0.5 d | under 0.5 ms |
| Reaper | Shading gradient and rim on oni face and hair, strand colour variance, turbulent soul stream | worker.ts drawOni*, drawSoul, core/reaper.ts | 1 d | about 1 ms |
| Crow vanish | Feather flip (squash x by cos spin) and a larger feather tier | core/feathers.ts, crowRenderer.ts | 0.25 d | negligible |

### Wave 2: G3 stages 1 to 3 (as specced in crow-realism.md)
Fixes, for every jutsu at once: edges and halos (s2), light wrap from the plate (s2), bloom on eyes, lightning, fire, cube, soul and flames (s3), grain on plate, log and oni (s3).

### Wave 3: G3 stage 4 ports, in this order
1. Fireball: fBm fragment shader ball, light term on the person. Deletes the 150 blobs.
2. Vortex warp: fragment shader at full res with bilinear sampling. Biggest perf win (frees an estimated 4 to 8 ms), fixes the aliasing.
3. Lightning blade: bolts in GL with bloom.
4. Crow dissolve: ember edge, per-region plate grade.
5. Hologram: projection shader (fresnel rim, scanlines, chromatic split).
6. Dust cube: fresnel glass with refraction, full-res noise-threshold void with a crumbling rim.
7. Reaper: noise-warped veil, soul and flame light on the person.
8. Clones and genjutsu atmosphere: relight and grade.

### Bugs found in passing (confirm each with a failing test before fixing)
- Hologram stops drawing on a frame with no mask (worker.ts:1112); reaper reuses the last mask. Confirmed by reading.
- Substitution with no plate plays the puffs over the live person and never swaps (worker.ts:2697).
- `logSprite` rebuilds on every 1 px box change (logSprite.ts:61).
- Fireball: `fireMs` only counts the flight, so charge, burst and puffs never trigger lite.
- Dust cube: `dustMs` counts cheap frames too, so lite kicks in late.
- Blade: REAPPEAR fade can end early when the anchor smoother returns null (core/blade.ts:44).
- Crow path does not reset `matchedAtMs`, so the first reveal may use a stale gain.

## Test plan
- Each wave 1 change that has maths (bolt shape, flame colour over life, drop shadow scale, fade-in alpha, mote colour pick, feather squash) gets a spec in `test/` first, with values from this plan.
- Drawing is checked by hand in a real call, with `[jutsucam]` timing lines for the jutsu's draw average before and after; no jutsu may move from under 8 ms to over it.
- Bugs: one failing test each where the logic lives in `src/core/`, else a manual repro noted in the commit.

## Open questions
- Wave order: wave 1 before G3, or G3 first?
- Should the wave 1 bugs ship alongside wave 1, or first, as a fix release?
- REAPPEAR heroes in crow vanish play their front-view frames backward: add back-view frames, or keep it?
