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
- Round 2: the person vanishes, so the empty room needs a captured plate or a background picture (`canStart` needs the plate, the popup says "needs room photo").

## Options
| Option | Look | Fit |
|---|---|---|
| A. Procedural spectre in canvas 2D: hood and cloak from bezier paths filled with dark gradients, smoke edge from drifting puffs (`smoke.ts` style), two glowing eyes, one bony arm from line segments | Our own design, animates freely, scales with the person | Existing pattern (all jutsus are procedural canvas 2D), testable maths |
| B. Pre-drawn reaper image shipped as an asset | Richer detail | No precedent for painted assets, stiff, the design must be drawn by someone |

## Recommendation
Option A. Round 2 keeps it: the giant ghost is drawn at half size and scaled up (soft body), its contour lines at full size.

## Decision
Developer, 2026-12-11, round 1:
- Reaper look: our own hooded figure, no horns, white spiky hair, knife or face of the anime's death god.
- Label: "Reaper seal".
- Placement: a hood above the head lands off screen in a normal webcam shot, so the figure's head stands over the shoulder, beside the head on the roomier side of the frame, inside the frame; its arm reaches across into the chest.

Developer, 2026-12-11, round 2, after a first look, with a frame of the anime as reference:
- Closer to the reference: a giant see-through pale ghost behind the person (thin dark contour lines, the room showing through), the soul as a glowing blue copy of the person pulled up in a spiralling blue stream, pale pink-white ghost flames floating around, thin gold bead strands hanging diagonally, the room tinted teal like a night sky.
- The person vanishes once the soul is captured, leaving the empty room; they come back only when the gesture is made again (`autoEndMs` null), like Vortex vanish.
- Reappear "released from the ghost": the ghost comes back and opens, the blue soul falls back to where the person was, and the person fades in from it in a soft burst of ghost flames.
- Kept from round 1: the cold mood during the charge, the grey drain before vanishing, and the arm into the chest, made more realistic (a tapered translucent limb with a real hand, no bones).
- Superseded: the person no longer stays drained in frame, and it no longer ends by itself.

Developer, 2026-12-11, round 3, after a second look with another reference frame:
- The demon appears higher and bigger: 1.4 box heights tall, its head a face height above the chin (4 % down the box without a face), at least one head half width from the top.
- Look: our own folklore oni, not the anime's death god (public repo, store listings): long wild white hair, two short curved dark horns, dark slate skin on the face and hands, cold eyes and a grim fanged mouth (no blade), a long white veil held open wide by clawed dark hands.
- Reappear reworked, "veil opens, soul descends": the demon returns with its veil closed, throws it open, the soul descends from it into the person's place, and the person forms from it as the veil closes and the demon fades. No burst.
- Soul brighter, cloudier, more contrast: a white-hot core over a wide blue cloud, cloudy puffs drifting inside.
- Ten hands instead of one arm: about ten pale clawed hands reach out of the veil behind the person at once, grab the soul and pull it up together.

Developer, 2026-12-11, round 4:
- The hands bring the soul into the veil, not up to the demon's head: the soul's path ends at the veil point, 2.8 hw below the head, held at least 1 hw above the frame bottom (`anchors.veil`). The reappear soul descends from there.
- After the grab the veil closes around the soul: VANISH veil = min(ghost, 1 - ramp(e - 1900, 300)).
- Asked for a blade in the demon's mouth: declined, with the hair, horns, dark skin and veil it completes the anime character; alternatives offered; the developer picked a short blade tucked in a dark cord across the veil, below the face.

## Spec (round 3 replaces round 2 where they differ)
- Anchors: demon height = 1.4 box heights; head y = chin y - 1.0 face height, else box top + 0.04 box height, at least 1.0 hw; the rest as below.
- `ReaperStep = {mood, ghost, veil, flames, beads, hands, soul, glow, drain, body}`; `veil` is how far the veil is spread (1 wide open), `hands` how far the hands reach.
  - VANISH: veil = ghost; hands = e < 1000 ? ramp(e - 500, 500) : 1 - ramp(e - 1700, 300); the rest as round 2.
  - VANISHED: all 0.
  - REAPPEAR (2000): back = 1 - ramp(e - 1600, 400); mood = flames = min(ramp(e, 300), back); ghost = beads = min(ramp(e, 400), 1 - ramp(e - 1500, 500)); veil = min(ramp(e - 400, 400), 1 - ramp(e - 1400, 500)); soul = 1 - ramp(e - 600, 600); glow = min(ramp(e - 400, 200), 1 - ramp(e - 1200, 400)); body = ramp(e - 1200, 400); drain = 1 - ramp(e - 1400, 500); hands 0. At 2000 it is IDLE's step.
- Hands: 10 (6 in lite) pale translucent forearms with dark clawed hands, from points on the veil around and behind the person, each reaching to a point on a small ring around the soul, so they drag it up as it rises.
- Drawing order: room plate where body < 1; night mood; beads; demon (veil body, hair, face, horns, clawed hands at the veil corners); person; hands; soul; flames.

## Spec (round 2)
- `reaperSeal`, label "Reaper seal", recorded gesture. `canStart` needs the segmenter and the plate. `autoEndMs` null. The popup says "needs room photo" without a plate. While VANISHED the hands run at the idle rate (`waiting`), and `backdropPlan("VANISHED", "reaperSeal")` is "picture", as for the dust cube: the segmenter rests.
- Anchors `reaperAnchors(face, box, frameW, frameH)`, all in pixels: chest = the point 1.2 face heights below the chin (landmark 152), else 35 % down the person box from its top, on the box centre. Figure height = 1.2 box heights, head half width hw = 0.17 x that. Side = +1 (figure on the right) when the box centre is left of the frame centre, else -1. Head x = the chin x, else the box centre. Ghost head x = head x + side (0.45 box width + hw), clamped to [1.4 hw, frameW - 1.4 hw]. Ghost head y = the chin y - 0.6 face height, else box top + 0.12 box height, at least 1.3 hw. Refreshed while CHARGING, frozen from VANISH 0 until IDLE.
- `ReaperStep = {mood, ghost, flames, beads, arm, soul, glow, drain, body, open, burst}`, `ramp(e, d)` = clamp(e / d, 0, 1). `body` is how much of the live person shows (1 present, 0 gone); `soul` is the soul's place on its path (0 chest, 1 ghost head); `glow` how much of the soul shows.
  - IDLE: body 1, the rest 0.
  - CHARGING: body 1, mood = ramp(e, 1000), flames = 0.5 ramp(e, 1000), the rest 0.
  - VANISH (2500): fade = 1 - ramp(e - 2200, 300); mood = fade, ghost = min(ramp(e, 600), fade), flames = min(0.5 + 0.5 ramp(e, 300), fade), beads = min(ramp(e - 200, 400), fade), arm = e < 1000 ? ramp(e - 500, 500) : 1 - ramp(e - 1700, 300), soul = ramp(e - 1000, 900), glow = min(ramp(e - 1000, 200), 1 - ramp(e - 1900, 300)), drain = ramp(e - 1000, 600), body = 1 - ramp(e - 1700, 500), open 0, burst 0.
  - VANISHED: all 0 (body 0): the empty room only.
  - REAPPEAR (2000): back = 1 - ramp(e - 1600, 400); mood = min(ramp(e, 300), back), ghost = min(ramp(e, 400), 1 - ramp(e - 1500, 500)), flames = min(ramp(e, 300), back), beads = ghost, open = ramp(e - 400, 400), soul = 1 - ramp(e - 600, 600), glow = min(ramp(e - 400, 200), 1 - ramp(e - 1200, 200)), burst = ramp(e - 1200, 500), body = ramp(e - 1200, 400), drain = 1 - ramp(e - 1400, 500), arm 0.
- Drawing order: the live frame; the plate over it where `body` < 1; the teal night mood (multiply by a pale teal, then a dark blue veil, both at `mood`); the gold bead strands and the giant ghost at `ghost` (behind the person); the person cut-out, drained grey by `drain`, at alpha `body`; the arm; the soul stream and soul; the ghost flames (in front); the burst.
- Giant ghost (our own design, faceless): a hooded head at the anchor, broad shoulders, long arms flowing outward and down, a robe down past the frame bottom. Body filled pale lavender-white (`#E6DCF2`) at 0.35, fading downward, drawn at half size; thin dark contour lines (`#2A2838`, 0.6) and a few robe folds at full size; a dark faceless hood opening with two faint cold eyes. Opens on REAPPEAR: a soft blue light grows in the hood (`open`).
- Gold bead strands: 3 thin strands of beads (`#D9B45A`, with a pale highlight) hanging diagonally across the ghost, swaying slowly, at `beads`.
- Ghost flames: 8 pale pink-white teardrops (4 in lite), tail up, glowing (`#FFE6F2` core to `#E6A0D2` edge), drifting and flickering along the frame edges, at `flames`.
- Arm: a translucent pale limb from the ghost's shoulder on the person's side: upper arm 0.35 hw wide tapering to a 0.22 hw wrist, a palm and four tapered fingers plus a thumb, contour lines like the ghost; it extends over `arm`, the fingers sink into the chest behind a ripple of light.
- Soul: the person's cut-out tinted blue (`#5AAAFF`), blurred, drawn additively at 0.6 scale on `soulPoint(chest, head, soul)` with alpha 0.9 `glow`; a spiralling stream of two intertwined blue bands from the chest to the soul (two turns), glowing (wide faint stroke under a thin bright one).
- Burst (REAPPEAR): 10 small ghost flames thrown outward from the chest, radius 0.3 hw to 2.5 hw, alpha 1 - burst.
- Sounds: `reaperCharge` (1 s) rumble `{at 0, duration 1, pitch 0, gain 0.3}`; `reaper` (2.5 s) rumble `{at 0, duration 0.6, pitch 0, gain 0.4}`, charge `{at 1, duration 0.9, pitch 120, gain 0.4}` as the soul is pulled, flap `{at 1.9, duration 0.3, pitch 0, gain 0.5}` as it is taken; `reaperEnd` (2 s) charge `{at 0, duration 0.6, pitch 90, gain 0.3}` as the ghost returns, flap `{at 1.2, duration 0.3, pitch 0, gain 0.5}` with the burst.

## Test plan
- Controller steps at CHARGING 0, 500, 1000; VANISH 0, 300, 500, 750, 1000, 1450, 1700, 1900, 2200, 2350, 2500; VANISHED; REAPPEAR 0, 200, 600, 900, 1200, 1450, 1600, 1800, 2000.
- `autoEndMs("reaperSeal")` null; `canStart` needs segmenter and plate; the popup status asks for the room photo; `backdropPlan` VANISHED is "picture".
- `reaperAnchors` as in round 1 (beside the head, roomier side, inside the frame, null without a person); `soulPoint` endpoints, curve and clamp.
- Sound plan timings for the three cues.

## Open questions
None.
