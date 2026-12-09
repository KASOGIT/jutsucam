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
Pending the developer's answers (Open questions).

## Spec (draft, literals fixed once the Decision is in)
- `vortexVanish`, label "Vortex vanish". `canStart` needs segmenter, face and plate.
- Pivot: chosen during CHARGING from the eyes, frozen at VANISH entry.
- VANISH (ms):
  - 0-200: plate under the person; darkening 0 to 0.5.
  - 200-1200: twist and pinch 0 to 1; ribbons thin out; darkening to 1.
  - 1200-1500: the dot shrinks to 0.
  - Ink lines 0-1800; crescents 200-1600.
  - Surroundings swirl peaks at 1200 and is flat by 2100.
  - 2100-2500: plain plate.
- REAPPEAR (ms):
  - 0-300: the dot grows, lines return.
  - 300-1300: twist 1 to 0.
  - 1300-1600: crossfade to the live person.
  - 1600-2000: swirl and lines fade.
- Core `src/core/vortex.ts`: `createVortexController()`, `twirl(point, center, radius, angle, pinch)`, `ribbonAlpha`, `pickPivot(eyes)`, `inkLineFrame`, `crescentFrame`.
- Worker: `drawVortex`, `resetVortex` (IDLE, resize, resetSession), `vortexMs` / `vortexLite`.
- Sounds: `vortexCharge`, `vortex`, `vortexEnd`, a low whoosh that spirals up in pitch and is sucked in; reverse on reappear. No crackle.

## Test plan
- Controller at VANISH 0, 199, 200, 700, 1200, 1500, 2100, 2500 and REAPPEAR 0, 300, 800, 1300, 1600, 2000.
- `twirl`: the centre maps to itself; at and beyond the radius, unchanged; angle 0 with pinch 0 is the identity; with falloff (1 - r/R)^2, angle pi at half radius turns pi/4.
- `ribbonAlpha`: threshold 0 keeps everything, 1 keeps nothing.
- `pickPivot`: picks the chosen eye; null without a face.
- `canStart` case; `autoEndMs`; sound plan timings.

## Open questions
1. Rendering: option A (recommended) or a WebGL2 shader (sharper, a pattern deviation)?
2. The mask: none (the vortex alone), or an original mask of our own design drawn over the face during the jutsu?
3. After the vanish: stay gone until the gesture is made again (like the dust cube), or come back by itself?
4. Which eye is the pivot: the right eye (as in the references) or the eye nearer the frame centre?
