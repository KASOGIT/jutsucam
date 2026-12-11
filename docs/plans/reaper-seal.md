# Reaper seal jutsu

## Question
A Reddit user asked for the anime's "reaper death seal": the user makes a long sign chain, a death god rises behind them, its arm passes through their body and pulls out a soul, which it swallows. Build it as a new recorded jutsu for one person on camera.

## Constraints
- No franchise names, characters or art in code, UI or sounds. The anime's death god (long white hair, horns, purple robe, knife held in the mouth, prayer beads) and the spiral seal on the belly are character art: none of them is drawn. The label is "Reaper seal".
- Recorded gesture, shared state machine: CHARGING 1000 ms, VANISH 2500 ms, VANISHED, REAPPEAR 2000 ms. `autoEndMs` ends VANISHED by itself (Fireball: 0).
- The reaper stands behind the person, so the person is drawn back on top from the segmenter cut-out (`segmentMask`, `cutoutAlpha`, as `drawClones` and the background picture do). Its arm and the soul are drawn over the person.
- Registration points: `docs/plans/dust-cube.md` lines 13-18 (`JutsuId`, `canStart`, `RECORDED`, `JUTSUS`, sound cues, `FILE_GAIN`, popup card, worker `CUES`, `CHARGE_CUES`, `JUTSU_SHORT`, gesture guard, draw dispatch, debug label, IDLE and resize resets, sound file list, `needHands`), plus `autoEndMs` in `fireball.ts` and the README and CLAUDE.md sound lists.
- Main canvas is CPU raster, about 16 ms of the 33 ms frame goes to the hand model. Lite mode above 8 ms of drawing, as `dustLite` and `vortexLite`.
- Colour change of the person: the `"color"` composite already used by the hologram (worker.ts:656), and `filter = "blur()"` already used for the chakra glow; both exist in Chrome and Firefox.
- Sounds generated in `crowSound.ts` from its existing kinds (`rumble`, `charge`, `flap`...), original only; optional user files `reaperCharge.mp3`, `reaper.mp3`, `reaperEnd.mp3` in the gitignored `sounds/`.
- Works without a room photo: the person never leaves the frame.

## Options
| Option | Look | Fit |
|---|---|---|
| A. Procedural spectre in canvas 2D: hood and cloak from bezier paths filled with dark gradients, smoke edge from drifting puffs (`smoke.ts` style), two glowing eyes, one bony arm from line segments | Our own design, animates freely, scales with the person | Existing pattern (all jutsus are procedural canvas 2D), testable maths |
| B. Pre-drawn reaper image shipped as an asset | Richer detail | No precedent for painted assets, stiff, the design must be drawn by someone |

## Recommendation
Option A.

## Decision
Developer, 2026-12-11:
- Outcome: the soul is pulled out and swallowed, the person stays in frame drained (grey, cold, faint pale outline). No room photo needed.
- Reaper look: our own hooded shadow spectre made of smoke, two cold glowing eyes, one long bony arm. No horns, white hair, robe colour, knife or beads.
- Ending: ends by itself, the soul flows back and colour returns.
- Label: "Reaper seal".
- Placement (review round, 2026-12-11): a hood above the head lands off screen in a normal webcam shot (head near the top, torso cut by the frame bottom). The spectre looms over the shoulder instead, beside the head on the side of the frame with more room, always inside the frame; its arm reaches across into the chest.

## Spec
- `reaperSeal`, label "Reaper seal", recorded gesture. `canStart` needs the segmenter only. `autoEndMs("reaperSeal")` = 3000 (drained hold).
- Anchors `reaperAnchors(face, box, frameW, frameH)`, all in pixels: chest = the point 1.2 face heights below the chin (landmark 152), else 35 % down the person box from its top, on the box centre. Spectre height = 1.2 box heights, hood half width hw = 0.17 x that. Side = +1 (spectre on the right) when the box centre is left of the frame centre, else -1. Head x = the chin x, else the box centre. Hood x = head x + side (0.45 box width + hw), clamped to [1.4 hw, frameW - 1.4 hw]. Hood y = the chin y - 0.6 face height, else box top + 0.12 box height, at least 1.3 hw (the hood top stays in frame). Anchors refresh while CHARGING, frozen from VANISH 0 to the end. The arm leaves the cloak on the person's side.
- `ReaperStep = {mood, spectre, eyes, arm, soul, swallow, drain, outline}`, `ramp(e, d)` = clamp(e / d, 0, 1):
  - IDLE: all 0.
  - CHARGING: mood = ramp(e, 1000), the rest 0.
  - VANISH: mood 1, spectre = ramp(e, 800), eyes = ramp(e - 500, 300), arm = e < 1400 ? ramp(e - 800, 600) : 1 - ramp(e - 2200, 300), soul = ramp(e - 1400, 800) (0 still in the body, 1 at the hood), swallow = ramp(e - 2200, 300), drain = ramp(e - 1400, 800), outline = ramp(e - 2000, 500).
  - VANISHED: mood 1, spectre 1, eyes 1, arm 0, soul 1, swallow 1, drain 1, outline 1.
  - REAPPEAR: mood = 1 - ramp(e - 1200, 800), spectre = 1 - ramp(e - 600, 1000), eyes = 1 - ramp(e, 400), arm 0, soul = 1 - ramp(e, 1200) (flows back from hood to chest), swallow = 1 - ramp(e, 200), drain = 1 - ramp(e - 800, 1200), outline = 1 - ramp(e - 800, 600).
- Drawing order each frame: live frame dimmed and cooled by `mood` (darken 0.35 mood, blue-grey tint), spectre behind (at `spectre`), person cut-out on top drained by `drain` (desaturate through the `"color"` composite with grey, darken 0.25, cool tint), pale outline at `outline` (blurred mask edge, white-blue, 0.6 alpha), arm, soul.
- Spectre: hood and cloak from bezier paths sized by the spectre height, dark smoke gradient (`#0B0D12` core to transparent), edges eaten by 30 drifting smoke puffs (14 in lite), rises from below the shoulders to its place over `spectre` with an ease-out; inside the hood only darkness and two eyes, pale cyan glow `#BFF4FF`, opening over `eyes`.
- Arm: from the cloak's right side to the chest, bony segments (forearm, wrist, 4 fingers) in grey-black with a pale rim; it extends along the path over `arm` and the hand sinks into the chest behind a ripple of light at the entry point.
- Soul: a pale ghost of the person, the cut-out tinted `#E8FBFF`, blurred, at 0.7 alpha and 0.6 scale, centred on the chest at soul 0, moving on a curve to the hood mouth at soul 1, stretched toward the hood and trailing 6 wisps; at `swallow` it shrinks into the hood and the eyes flare once.
- Sounds: `reaperCharge` (1 s) rumble `{at 0, duration 1, pitch 0, gain 0.3}`; `reaper` (2.5 s) rumble `{at 0, duration 0.8, pitch 0, gain 0.4}` (the rumble voice has no pitch), charge `{at 1.4, duration 0.8, pitch 120, gain 0.4}`, flap `{at 2.2, duration 0.3, gain 0.5}`; `reaperEnd` (2 s) charge `{at 0, duration 1.2, pitch 120, gain 0.35}`.

## Test plan
- Controller steps at CHARGING 0, 500, 1000; VANISH 0, 500, 800, 1400, 2000, 2200, 2500; REAPPEAR 0, 400, 1200, 2000; VANISHED values.
- `autoEndMs("reaperSeal")` = 3000; `canStart` true with the segmenter alone, false without it.
- `reaperAnchors`: chest from the chin and face height; fallback to the person box; hood beside the head on the roomier side; a box filling the frame keeps the hood inside it; null with no person box.
- `soulPoint(chest, hood, soul)`: chest at 0, hood at 1, on the curve between, monotonic toward the hood.
- Sound plan timings for the three cues; the popup row and its label.

## Open questions
None.
