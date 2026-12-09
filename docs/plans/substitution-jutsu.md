# Substitution jutsu

## Question
Add a fourth jutsu: on its recorded gesture, a puff of smoke covers the user, then a wooden log stands where they were, over the empty-room photo. The same gesture brings them back with another puff. Reuse the existing jutsu architecture (`docs/plans/vanish-jutsu.md`, M1 to M9).

## Constraints
- A new jutsu adds its id to `JutsuId` (`src/core/settings.ts:5`) and touches every per-jutsu point: `canStart` (`src/core/clones.ts:24`, today a new id falls through to the hand model), `RECORDED` (`src/core/gesture.ts:12`), `SoundCue`, `SOUND_WINDOW_S`, `COUNTS` (`src/core/crowSound.ts`), `FILE_GAIN` (`src/page/micMix.ts:7`), `JUTSUS` (`src/core/popupView.ts:30`), the popup card (`src/popup/popup.html`, `popup.ts`), and in `src/engine/worker.ts`: `CUES`, `JUTSU_SHORT`, the jutsu check in `onGestureRequest`, the draw dispatch, the sound file list, the debug label.
- Shared state machine and timings stay (vanish-jutsu.md: arm 150 ms, charge 1000 ms, VANISH 2500 ms, end hold 1000 ms, REAPPEAR 2000 ms). A per-jutsu controller sits beside the effect controller, like `createCloneController`.
- A jutsu fires only from its recorded gesture; any gesture ends the effect. A new pose must stay above 0.25 pose distance from the other recordings.
- No copyrighted art or audio: sprites are procedural, sounds generated, `sounds/<cue>.mp3` overrides them.
- No new dependency. The popup follows the design lock (tokens only).
- Logs go through `log()` and `logError()`. `src/core/` stays pure and Node-tested.
- Budget 33 ms a frame. The hand model already runs outside IDLE (about 16 ms).

## Options
- **A. Procedural log in the worker (canvas 2D)**: bark and end-grain rings drawn once into a cached OffscreenCanvas, rebuilt on size change. New `src/engine/logSprite.ts`. One `drawImage` a frame. About half a day. Risk: the look needs hand tuning.
- **B. Committed original SVG rendered to PNG**: same render path as the icons, fetched and decoded in the worker. Adds a binary, a build copy line, an async load and its failure path. About 0.75 day.
- **C. A new cell in the crow atlas**: smallest diff, but the 64 px cell is blurry at body size (about 280 px). Rejected.

## Recommendation
Option A. The log is sized and placed from the person box frozen at the end of CHARGING, drawn over the colour-matched plate, under three smoke puffs on the body. Readiness needs the room photo only.

## Decision
2026-12-09, developer: option A (procedural log), the log drops in with a tilt and a bounce, sound is the POOF plus a generated wood knock on landing, nothing on screen during the charge.

## Spec
- `JutsuId` gains `substitution`. Popup label "Substitution", ids `record-substitution`, `substitution-status`. No `jutsus.substitution` settings block (nothing to tune yet).
- `canStart("substitution", ready)` is `ready.plate`.
- New `src/core/substitution.ts`:
  - `createSubstitutionController().update(state, tMs)` returns `{ segmenter, hidden, puffMs }`:
    - IDLE: `false, false, null`. CHARGING: `true, false, null` (segmenter on to freeze the box).
    - VANISH: `segmenter false`; `hidden` from 150 ms; `puffMs` = elapsed while under 700, else null.
    - VANISHED: `false, true, null`.
    - REAPPEAR: `hidden` before 150 ms; `puffMs` as in VANISH.
  - `logLayout(box | null, width, height)` returns `{ x, y, w, h }` in pixels: `h = 0.7 × box height`, `w = 0.45 × h`, centred on the box, base on the box bottom. Null box: centred, base at the frame bottom, `h = 0.5 × height`. On 1000 × 500:
    - box x 0.3 to 0.7, y 0.2 to 1: `{ 437, 220, 126, 280 }` (x = 500 − 63).
    - box x 0.6 to 0.9, y 0.4 to 0.9: `{ 710.625, 275, 78.75, 175 }`.
    - null: `{ 443.75, 250, 112.5, 250 }`.
- `logDrop(tMs)` in `src/core/substitution.ts`, `tMs` from the start of VANISH, returns `{ dy, angle }` (`dy` as a fraction of the log height, negative is up; `angle` in degrees):
  - before 300 ms: `null` (no log yet, smoke only).
  - 300 to 550 ms, falling (quadratic ease-in): `dy` from −0.6 to 0, `angle` from 12 to 0. At 300: `{ −0.6, 12 }`; at 550: `{ 0, 0 }`.
  - 550 to 700 ms, bounce: `dy` up to −0.08 and `angle` to −3 at 625 ms, back to `{ 0, 0 }` at 700 ms.
  - from 700 ms, and in VANISHED: `{ 0, 0 }`.
  - REAPPEAR: no drop; the log stays at rest until the cut at 150 ms.
- Draw while hidden: matched plate, log (translated by `dy × h`, rotated by `angle` around its base centre), puffs. Puffs: 3 of 24 particles at 25, 50 and 75 % of box height, radius 0.6 × box width.
- Plate colour: sample every 100 ms during CHARGING (today only inside the crow path, every 250 ms), snap at the swap.
- Sound: cue `substitution` is the clones' POOF at 0, a wood knock at 0.55 s (gain 0.6) and a softer one at 0.7 s (gain 0.3), window 0.8 s. Cue `substitutionEnd` is the POOF only, window 0.5 s. The knock is a new `SoundEvent.kind` `"knock"`, synthesized in `micMix.ts` (short band-passed noise burst with a fast decay, about 80 ms). Files `sounds/substitution.mp3`, `sounds/substitutionEnd.mp3`.
- Failures: no plate means cannot arm, status "not recorded, needs room photo" or "needs room photo". Plate stops fitting mid-effect: live frame, no log. Log sprite throws: plate only, `logError`.

## Test plan
- Controller at 0, 149, 150, 699 and 700 ms in VANISH and REAPPEAR, plus IDLE, CHARGING and VANISHED.
- `logLayout`: the three cases above.
- `canStart("substitution")`: plate only gives true; segmenter and hands without plate give false.
- `logDrop` at 0, 299, 300, 550, 625, 700 ms and in VANISHED, with the literals above.
- `crowSoundPlan("substitution")`: POOF at 0, knocks at 0.55 (gain 0.6) and 0.7 (gain 0.3), window 0.8 s. `("substitutionEnd")`: one POOF, window 0.5 s (`test/crowSound.test.ts` pins the window map).
- `readRecordings` keeps a `substitution` recording; `jutsuStatus` shows "not recorded, needs room photo".
- Hand checks in a call: the cut at 150 ms hides behind the smoke, the log sits on the floor line, plate colour matches.

## Open questions
None.
