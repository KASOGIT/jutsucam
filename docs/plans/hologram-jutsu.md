# Hologram jutsu

## Question
A new jutsu, triggered by a recorded gesture, that turns the user into a hologram projection, based on the developer's reference image:
- a near-black silhouette;
- jagged chromatic edges along its outline (RGB split, mostly green and purple);
- glowing eyes;
- the room dimmed toward blue-grey;
- rainbow interference bands across the lower body;
- a light glitch jitter.

The label and art stay generic: no franchise names, and no copy of the ringed eye design from the reference.

## Constraints
- **Registration.** A jutsu is registered in these places:
  - `JutsuId` (`settings.ts`), `canStart` (`clones.ts`), `RECORDED` (`gesture.ts`), `JUTSUS` (`popupView.ts`; `needsPlate` stays false);
  - the sound cues in `crowSound.ts` (`SoundCue`, `SOUND_WINDOW_S`, `COUNTS`, the plan) and `FILE_GAIN` (`micMix.ts`);
  - a popup `<details>` card plus its row;
  - in the worker: the controller, `CUES`, the draw dispatch, the gesture guard, `JUTSU_SHORT`, the debug label, and the IDLE and resize resets;
  - README tables and the CLAUDE.md sounds list.
- **Gesture.** Every jutsu uses a user-recorded gesture, so there is no default gesture. Any recorded gesture or the seal ends an active jutsu (`gesture.ts:170`).
- **Lifecycle.** The shared state machine runs arm 150 ms, charge 1000 ms, VANISH 2500 ms and REAPPEAR 2000 ms. VANISHED has no timeout unless `autoEndMs` (`fireball.ts:62`, which returns null for everything except fireball) gives one.
- **Mask.**
  - The segmenter gives a 256x144 Float32 confidence mask (`SEG_WIDTH`, `MASK_KEEP` 0.5). It is valid only inside its callback.
  - `cutoutAlpha` (`clones.ts:119`) already writes RGB 0 with the mask as alpha: upscaled, that is the black silhouette.
  - `distanceInside` gives a distance-to-edge field. Nothing computes edges yet.
- **Eyes.** `eyeGlow` (`worker.ts:601`) is tied to the crow-vanish `Effect` and hard-codes red. Reusing it means factoring out the gradient loop and passing a color. The face model then runs alongside the segmenter, a combination no jutsu uses today.
- **Performance.**
  - The budget is 33 ms a frame. Hands plus the segmenter take about 16 ms; the face model's cost is unmeasured.
  - The main `ctx` is `willReadFrequently` (CPU raster), so filters run only on 256x144 side canvases; reading full-resolution pixels costs 10 ms or more at 720p.
  - Fireball's precedent is a timer that switches the session to a cheaper mode (`fireLite`, 8 ms).
- **Random numbers.** `mulberry32` exists as a private copy in both `blade.ts` and `lightning.ts`.
- **Popup.** The design lock applies (tokens only). Engine drawing may use literal colors.

## Options
- **A. Canvas compositing.** The silhouette from the upscaled cutout. The rim is 3 tinted mask copies offset per channel and drawn with `lighter`. The jitter is per-strip x offsets, the bands a gradient strip drawn `source-in` the mask, and the dim one fill. About 2 to 4 ms. The rim reads as a soft halo, not a jagged edge. 1.5 days.
- **B1. A, plus a noisy edge band computed at mask size in core.** The edge band comes from mask confidence with seeded noise on the threshold, as `dissolve.ts` does each frame. It adds about 1 ms, gives the most jagged edge, and is unit-testable. 2 days.
- **C. WebGL2 shader.** The best look, at 1 to 2 ms, in 3 or more days. It needs no new dependency (`crowRenderer.ts` already uses WebGL), but it deviates from the current pattern: escalation.

## Recommendation
B1: canvas compositing with the noisy edge band in core. Keep C in reserve in case the look falls short.

## Decision
2026-12-09, by the developer:
- B1: canvas compositing with the noisy edge band computed in core.
- It stays on until a gesture ends it. `autoEndMs("hologram")` is null.
- The eyes glow white-cyan (`rgb(200, 250, 255)`), and `canStart` requires the face model.

## Spec
- `JutsuId` gains `"hologram"`. It is recorded in the popup like the others. `canStart` needs the segmenter and the face model.
- `src/core/hologram.ts`:
  - `createHologramController().update(state, t)` gives `{ level, segmenter, face }`: CHARGING ramps from 0 to 1 over the charge; VANISH and VANISHED are 1; REAPPEAR reaches 0 by 300 ms; IDLE is 0. The models run while charging or while the level is above 0. The worker adds the flicker while charging.
  - `jitterOffsets(seed, strips, max)` and `rimOffsets(seed, max)`: the same seed gives the same offsets, bounded by the maximum. The worker seeds them with `floor(t/90)` and `floor(t/80)`.
  - `bandPhase(t)`: periodic.
  - `edgeBand(mask, w, h, seed, out)`: 0 deep inside and outside, above 0 on the boundary, and 0 on the frame border.
- `mulberry32` is exported once, from a shared module, and `blade.ts` and `lightning.ts` import it.
- Worker `drawHologram`:
  - the room dimmed toward blue-grey;
  - the black silhouette;
  - the RGB-split rim (green and purple, with `lighter`);
  - the bands below the shoulders;
  - white-cyan glowing eyes, from the eye-glow gradient factored out of `eyeGlow` with a color parameter (crow vanish keeps its red);
  - a strip jitter;
  - a `holoMs` timer for the drawing only (without the segmenter and the face model), with a lite mode that drops the bands and the RGB split above 8 ms.
- Sounds: the `hologram` cue on VANISH and `hologramEnd` on REAPPEAR, generated, overridable by `sounds/hologram.mp3` and `sounds/hologramEnd.mp3`.
- A popup card "Hologram", and the README and CLAUDE.md updated.

## Test plan
- `test/hologram.test.ts`: the level at each state boundary (CHARGING 500 ms gives 0.5, VANISH 300 ms gives 1, REAPPEAR 300 ms gives 0, IDLE gives 0), the offsets being deterministic and bounded, the band phase being periodic, and the edge alpha on a synthetic disc mask.
- Existing tests extended: `canStart`, `RECORDED`, `JUTSUS`, the crowSound windows and plans, `autoEndMs("hologram")`.
- By hand in a call: the look against the reference, `holoMs` in the debug log, the lite mode, and ending it with a gesture.

## Open questions
None.

## Revision after the first live test (2026-12-09)
The first version felt too aggressive ("electricity"). The theme is discretion: edge and hollow.
- No static: `hologram` is one quiet hum (rumble 0.8 s, gain 0.2), `hologramEnd` a shorter one (0.3 s, gain 0.15).
- No glitch: the strip jitter, the charging flicker and the per-frame edge reseed are gone (`jitterOffsets` and `rimOffsets` removed). The edge seed is fixed, the edge is softened with a small blur, the split is a fixed shift.
- Colors run left to right across the person box, merged, drifting once every 8 s (`bandPhase`), and fade in from 0.3 of the box height down. The second outline copy carries the same rainbow instead of purple.
- Eyes: a violet eye clipped to the eye opening, five dark purple rings around a dark pupil, a pale shine, over a soft violet glow (replaces the white-cyan glow).

## Revision after the second live test (2026-12-09)
- Colors are darker and steady: a fixed deep rainbow (hue 0 to 300, saturation 90%, lightness 42%) at 0.4 alpha on the body, no drift (`bandPhase` removed). The rainbow follows the person box eased by 0.15 a frame (`smoothBox`), so mask jitter no longer moves it.
- Two white cloud emblem outlines on the body, clipped to the silhouette, placed from the eased face box (`landmarkBox`, `cloudSpots`): one on the chest at (face center + 0.9 fw, chin + 1.1 fw), size 0.9 fw; one at (face center - 1.1 fw, chin + 2.4 fw), size 0.8 fw, where fw is the face width in pixels. The outline is a generic union of circles drawn once to a sprite.
