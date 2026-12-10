# Vortex vanish jutsu

## Question
The developer asked to recreate a masked anime character's vanish technique from two reference GIFs and two stills: the person is twisted into a spiral centred on one eye and sucked into it, then gone. Build it as a new recorded jutsu, "Vortex vanish".

What the references show (frames analysed 2026-12-09; the GIFs stay in the session scratchpad, never in the repo):
- Clip A (1 s, 20 frames): the silhouette tears into dark curved ribbons that whip around a fixed pivot on one eye, stretch into long streamers, thin to wisps and are sucked into the pivot, which shrinks to a dot. Then only the background is left.
- Clip B (1 s, 15 frames) and the stills: the surroundings twist into a spiral whirlpool around the head, with thin black ink lines spiralling in and pale crescent blades orbiting the head. The head smears into the vortex centre.

## Constraints
- No franchise names, characters or art in code, UI or sounds. The character's mask is character art: it is not drawn (see Open questions). The label is "Vortex vanish".
- Recorded gesture, shared state machine: CHARGING 1000 ms, VANISH 2500 ms, VANISHED, REAPPEAR 2000 ms.
- The empty room needs a captured plate: `canStart` needs the plate, as for the crow vanish and the dust cube.
- Main canvas is CPU raster. Full-size `getImageData` per frame costs 10 ms or more; the hand model takes about 16 ms of the 33 ms budget. Lite mode above 8 ms of drawing, as `dustLite`.
- No pixel-warp code exists yet. Small-grid CPU pixel work (mask-size `getImageData`, `putImageData`, `drawImage` upscale) is the existing pattern. A WebGL2 renderer exists only for the crows (`src/engine/crowRenderer.ts`); a new one is a pattern deviation and needs the developer's decision.
- Pivot: the eyes from the face landmarker (`faceLandmarks`, `sharinganEyes`); person mask from `segmentMask` / `segment`; room from `matchedPlate()`.
- Sounds generated in `crowSound.ts`, original only; optional user files in the gitignored `sounds/` (`vortex.mp3`, `vortexEnd.mp3`, `vortexCharge.mp3`). No electric crackle (developer, dust cube round).
- Registration checklist: `docs/plans/dust-cube.md` lines 13-18, plus `canStart` in `src/core/clones.ts`.

## Options
| Option | Look | Cost at 720p (estimate) | Fit |
|---|---|---|---|
| A. CPU grid warp, 384x216 (256x144 in lite) | Soft at the 3 to 5x upscale, hidden by the dark ribbons; ink lines, crescents and dot drawn full size | 1 to 3 ms | Existing small-grid pattern; the maths is pure and tested under Node |
| B. WebGL2 shader, composited like the crows | Sharp | Shader under 1 ms plus frame upload and readback (unmeasured) | Pattern deviation; untestable under Node; still needs a fallback, so A gets built anyway |
| C. Triangle mesh warp in 2D canvas | Sharp, faceted, hairline seams | About 500 clipped blits, likely over 10 ms | No precedent |
| D. Concentric rings rotated about the pivot | Sharp, stepped | About 24 clipped rotated blits | Reserve if A looks too soft |

## Recommendation
Option A. The warp is drawn on the mask grid from two sources:
- the surroundings: the plate (never the live frame, which holds the person), twirled around the pivot;
- the person: the live cut-out, twirled and pinched into the pivot, its alpha gated by a spiral stripe term (angle + k ln r) whose threshold rises, so the silhouette breaks into ribbons that thin out, darkened toward black.
On top, full size: thin black ink lines spiralling in, pale crescent blades orbiting the pivot, and the dot that shrinks to nothing.

## Decision
Developer, 2026-12-09:
- Rendering: option A, the CPU grid warp.
- An original "Spiral mask" over the face during the jutsu. The developer first asked for a copy of the character's mask; declined (character art, public repo). Agreed instead: the generic idea (one eye hole, a spiral around it) with our own shape, colours and pattern. Revised after the first live test (the flat paper look was rejected): deep red lacquer with grain, moulded shading, a forehead gloss and a dark rim, the person's own face outline with a pointed chin, one carved black spiral groove (3 turns) around a dark eye hole with a raised lip, two carved marks on the other cheek. Never orange: orange with spiral grooves is the character's mask, so the spiral stays and the colour is our own.
- Stay gone: the empty room holds until the gesture is made again (`autoEndMs` null), then REAPPEAR.
- Pivot: the person's own left eye (landmark side, so on the right of an unmirrored frame).

## Spec
- `vortexVanish`, label "Vortex vanish", recorded gesture. `canStart` needs segmenter, face and plate. `autoEndMs` null. The popup says "needs room photo" without a plate (the dust cube too: it needs the plate since its third round).
- `VortexStep = {face, mask, plate, dark, twist, ribbons, dot, lines, blades, swirl}`, `ramp(e, d)` = clamp(e / d, 0, 1):
  - IDLE: all 0, face false.
  - CHARGING: face true, mask = ramp(e, 600), the rest 0.
  - VANISH: face false, mask 1, plate = ramp(e, 200), dark = e < 200 ? 0.5 ramp(e, 200) : 0.5 + 0.5 ramp(e - 200, 1000), twist = ribbons = ramp(e - 200, 1000), dot = e < 1200 ? ramp(e - 200, 300) : 1 - ramp(e - 1200, 300), lines = min(ramp(e, 200), 1 - ramp(e - 1500, 300)), blades = min(ramp(e - 200, 200), 1 - ramp(e - 1300, 300)), swirl = e < 1200 ? ramp(e, 1200) : 1 - ramp(e - 1200, 900).
  - VANISHED: face false, mask 1, plate 1, dark 1, twist 1, ribbons 1, dot 0, lines 0, blades 0, swirl 0.
  - REAPPEAR: face true, mask = 1 - ramp(e - 1600, 400), plate = 1 - ramp(e - 1300, 300), twist = ribbons = dark = e < 300 ? 1 : 1 - ramp(e - 300, 1000), dot = e < 300 ? ramp(e, 300) : 1 - ramp(e - 1000, 300), lines = blades = swirl = min(ramp(e, 300), 1 - ramp(e - 1600, 400)).
- `twirl(p, c, R, angle, pinch)` gives the source point a destination point samples. d = p - c, r = |d|; r >= R or r = 0: p unchanged. Else f = (1 - r/R)^2, the source is c + d rotated by angle f, scaled by 1 + pinch f / (1 - pinch) (pinch in [0, 1)).
- `ribbonAlpha(dx, dy, threshold)`: 5 spiral arms, band = 0.5 + 0.5 cos(5 (atan2(dy, dx) + 1.2 ln r)), alpha = clamp((band - (1.15 threshold - 0.15)) / 0.15, 0, 1). Threshold 0 keeps all, 1 keeps none.
- `pickPivot(eyes)`: the person's left eye, the second of `sharinganEyes` (iris 473), as `{x, y, radius}`; null with fewer than 2 eyes. No face during the charge: the worker falls back to the top centre of the person box.
- `spiralPoints(c, inner, outer, turns, steps, phase = 0)`: steps + 1 points, point i at radius inner + (outer - inner) i/steps and angle phase + 2 pi turns i/steps.
- `maskOutline(landmarks)`: the 36 face oval landmarks [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109] in that order; the chin (152) moved down by 0.08 x the oval height, its neighbours 377 and 148 by 0.04 x.
- Spiral mask drawing (worker): a radial red lacquer fill, with the left eye drawn through the hole as the app's own pinwheel Sharingan (`drawSharingan`, morph 1), spinning (`#F2A196` to `#D25A52` to `#8C2C32`, pale red after the second live test, lit from the top left) with side relief shading, grain overlay and a screen gloss, a dark eye hole ellipse 1.3 x the left eye with a carved lip, a carved spiral groove of 3 turns from the hole to 0.9 x the face radius clipped to the outline (groove 0.03 x face width: lit lower wall, shadowed upper wall, `#100306` bottom), two short ink marks near the right cheek (landmark 50). On the live frame in CHARGING and from REAPPEAR 1300; painted on the person cut-out before the warp otherwise.
- Worker warp on a 384 x 216 grid (256 x 144 in lite, `vortexLite` above 8 ms): background = the plate (black without one) twirled around the pivot, R = 0.75 x the frame diagonal, angle 4.5 swirl, faded to transparent toward R so the full-size plate shows beyond; person = the cut-out (live frame in the segmenter mask, with the mask painted on) twirled with R = 1.5 x diagonal, angle 4 pi twist, pinch 0.97 twist, alpha gated by `ribbonAlpha` at ribbons, colour darkened by 0.85 dark. Drawn with alpha `plate` over the live frame after a full-size plate at the same alpha. Pivot frozen in VANISH and VANISHED, refreshed while face is true.
- Full-size on top: 6 thin grey-black ink spiral arms (`spiralPoints`, 1.25 turns, from the dot to 0.8 x diagonal, rotating) at `lines`; the wind at `blades`: 5 dark grey smoky ribbons with torn edges and fibre streaks sweeping round the pivot, and a ring of fine hatch ticks (the second live test asked for more wind and dark lines instead of the pale crescents); the spinning pinwheel Sharingan at the pivot, 1.45 x the iris radius, at `dot` (the third live test asked for a bigger eye that stays until the person is gone, in place of the dark dot). 3 ink arms at half opacity, 4 wind ribbons with 2 fibres each, and a translucent wave in the room swirl: the twist ripples with the radius (0.25 rad, wavelength 0.08 x diagonal) and pale spiral bands lighten it by up to 28 %.
- Sounds (no crackle): `vortexCharge` (1 s) charge `{at 0, duration 1, pitch 80, gain 0.3}`; `vortex` (2.5 s) charge `{at 0, duration 1.2, pitch 160, gain 0.45}` then flap `{at 1.2, duration 0.3, gain 0.5}` as the dot closes; `vortexEnd` (2 s) flap `{at 0, duration 0.3, gain 0.5}` as the dot opens, charge `{at 0.3, duration 1, pitch 160, gain 0.4}`.

## Test plan
- Controller at VANISH 0, 199, 200, 700, 1200, 1500, 2100, 2500 and REAPPEAR 0, 300, 800, 1300, 1600, 2000.
- `twirl`: the centre maps to itself; at and beyond the radius, unchanged; angle 0 with pinch 0 is the identity; with falloff (1 - r/R)^2, angle pi at half radius turns pi/4.
- `ribbonAlpha`: threshold 0 keeps everything, 1 keeps nothing.
- `pickPivot`: picks the left eye; null without a face.
- `spiralPoints`: first point at the inner radius, last at the outer, `turns x 2pi` total angle, radius growing monotonically.
- Controller `mask`: 0 at CHARGING 0, 1 from 600, 1 through VANISH and VANISHED (drawn on the cut-out only), fading out over REAPPEAR 1600-2000.
- `canStart` case; `autoEndMs`; sound plan timings.

## Open questions
None.
