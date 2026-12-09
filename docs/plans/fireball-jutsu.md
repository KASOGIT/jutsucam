# Fireball jutsu

## Question
A new recorded-gesture jutsu: fire gathers at the mouth (charge), a fireball is blown out of the mouth (cast), it burns, then fades into smoke. User-facing name "Fireball" (generic, like the other jutsus; no franchise names or art). What does it touch, where does the mouth come from, how is the fire drawn within the frame budget?

## Constraints
- Touch points, as for substitution (`substitution-jutsu.md:7`): `JutsuId` (`src/core/settings.ts:5`), `canStart` (`src/core/clones.ts:24`), `RECORDED` (`src/core/gesture.ts:12`), `JUTSUS` (`src/core/popupView.ts:31`; no plate needed), `SoundCue` / `SOUND_WINDOW_S` / `COUNTS` (`src/core/crowSound.ts:1-5`), `FILE_GAIN` (`src/page/micMix.ts:7`), popup card (`src/popup/popup.html`) and row (`src/popup/popup.ts:180`), worker `CUES` (:1190), `JUTSU_SHORT` (:1296), gesture guard (:1052), draw dispatch (:1266), sound files (:1401), debug label (:1329), controller instance (:175), IDLE reset (:1250). README table, GIF table, sounds; CLAUDE.md sounds list.
- Mouth: `face_landmarker.task` is already loaded (`worker.ts:312-328`, numFaces 1, 478 points). Lips: 13 (upper inner), 14 (lower inner), 61 / 291 (corners), checked against the installed bundle. No new model, no escalation. The face model runs only when a controller asks for it (`effectController.ts:27`).
- Shared state machine (`src/core/vanishStateMachine.ts`): arm 150 ms, charge 1000 ms, VANISH 2500 ms, end by a gesture held 1000 ms after release, REAPPEAR 2000 ms. **No timeout in VANISHED**: an effect stays until the user ends it.
- Budget 33 ms a frame (about 30 fps at 1280x720). Hands take about 16 ms. The face model's cost was never measured (`faceMs` timer exists).
- Reusable: additive radial glow (`glow.ts`, drawn with `lighter`), the blade controller and `createAnchorSmoother` (`src/core/blade.ts:22-61`), sparks (`blade.ts:113`), smoke puffs (`smoke.ts`), cached procedural sprite (`src/engine/logSprite.ts`).
- Procedural art only; `sounds/fireball.mp3` and `sounds/fireballEnd.mp3` may override. Logs through `log()` / `logError()`. `src/core` stays pure.

## Options
- Mouth: **A1** existing face landmarks (no download, about 2 h; risk: a gesture in front of the mouth hides the lips) vs A2 a new model (escalation, no gain).
- Fire: **B1** one soft blob cached in an OffscreenCanvas, many drawn under `lighter` plus 3 gradient layers (about 1 day; risk: fill rate) vs B2 gradient layers only (half a day, reads as a glowing ball; kept as the fallback) vs B3 sprite sheet (art rights; rejected).
- Shape: **C1** the ball grows toward the camera and drifts to the frame centre, filling the frame (no mirror or head-yaw handling; the user is hidden for a few seconds) vs C2 the ball travels sideways off frame (needs head yaw and mirror handling, +half a day).
- End: **M1** add an optional `autoEndMs` to the shared machine so the fireball ends by itself vs M2 no change (the fire burns until the user makes a gesture).

## Recommendation
A1, B1 with B2 as fallback, C1, M1. About 2 days.

## Decision
2026-12-09, developer: A1, B1 (B2 fallback), C1 (at the camera), M1 (ends by itself after 3 s of burn), and a low rumble during the charge.

2026-12-09, after the first hand test ("works"), developer: the fire leaves the mouth as a stream in the direction the head points and swells into a ball at its end (reference: a character breathing a stream that ends in a ball). The direction follows the head through the cast and burn. A face turned less than the threshold keeps the C1 effect (at the camera, frame filled). Sideways, the person stays visible beside the ball. See "Sideways cast" in the Spec.

2026-12-09, after the second hand test, developer: the jet grows for under a second, then the ball detaches and explodes; head turned, it bursts at the frame edge it flies to; facing the camera, it bursts on the screen. A quick end (burst, then about 1.5 s of smoke) replaces the 3 s burn. See "Jet and burst" in the Spec, which supersedes the burn and the stream reach above.

## Spec
Superseded in part: "Jet and burst" below replaces the burn timings, the 3000 ms auto-end and the stream reach in the bullets and the Test plan before it.
- `JutsuId` gains `"fireball"`, label "Fireball". `canStart("fireball")` returns `ready.face`.
- Timings: arm 150, charge 1000, VANISH (cast) 2500, VANISHED (burn) ends by itself at 3000 (M1) or by a gesture after release and 1000 ms hold, REAPPEAR (fade) 2000.
- Shared machine (M1): optional dep `autoEndMs: () => number | null`; VANISHED enters REAPPEAR when `elapsed >= autoEndMs()`. `null` keeps today's behaviour for every other jutsu.
- `src/core/fireball.ts`:
  - `createFireballController().update(state, tMs)` returns `{ face, charge, flight, burn, smoke, puffMs }`:
    - CHARGING: `face` true, `charge = elapsed/1000`.
    - VANISH: `flight = min(1, elapsed/1500)`; `burn` 0 before 1500, 1 from 1500.
    - VANISHED: `flight` 1, `burn` 1.
    - REAPPEAR: `burn = max(0, 1 - elapsed/600)`, `smoke = 1 - elapsed/2000`, `puffMs = elapsed` while under 700.
  - `mouthAnchor(landmarks, width, height): Anchor | null`: null under 478 points; centre is the midpoint of 13 and 14, `r` the distance from 61 to 291, in pixels. Smoothed by `createAnchorSmoother`. Launch point: the last non-null anchor of the charge, else `{ x: width/2, y: 0.6·height, r: 0.08·width }`.
  - `fireballBall(origin, width, height, u): Anchor`: `r1 = 0.75·hypot(width, height)`, `r = origin.r·(r1/origin.r)^u`, `k = (r - origin.r)/(r1 - origin.r)`, centre moves from the origin to the frame centre by `k`.
  - `emberFrame(ember, ageMs)`: life 500 ms, position `start + (mouth - start)·u²`, alpha `u`; null at 500 or later.
- Draw: 3 gradient layers plus at most 150 blobs of radius at most 0.15·height; if `fire avg` exceeds 8 ms, gradients only. End smoke reuses `spawnPuff`.
- Budget: segmenter off; face model in CHARGING only; hands as today.
- Sound: cue `fireball` on VANISH, window 2.5 s: noise roar bursts at 0, 0.6 and 1.2 s (0.9 s each, gains 0.4, 0.6, 0.5) plus 20 crackles. Cue `fireballEnd`: POOF, window 0.5 s.
- Charge sound: cue `fireballCharge`, played when the fireball enters CHARGING (the only cue on that edge; the worker gains a CHARGING trigger for jutsus that define one). Window 1.0 s: a new `kind: "rumble"` in `micMix.ts`, low-passed noise with the cutoff sweeping 200 to 800 Hz and gain ramping 0 to 0.5 over 1.0 s. If the charge is cancelled, the rumble simply ends with its 1 s window. `sounds/fireballCharge.mp3` may override.

### Sideways cast
- `headAim(landmarks, width, height): { x, y, turn } | null`: the face normal, `cross(p454 - p234, p152 - p10)` in pixels (x·width, y·height, z·width), turned to point at the camera (negative z), normalized. `turn = hypot(nx, ny)` (sine of the angle off the camera axis); `(x, y)` is `(nx, ny)` normalized, `(0, 0)` when `turn` is 0. Null under 478 points.
- `castMode(aim): "camera" | "side"`: `"side"` when `aim` is not null and the yaw part `turn·|x| >= 0.35`, read once on the VANISH edge from the smoothed aim. Pitch alone never casts sideways (a laptop camera below the eyes reads as a head tilted up).
- `breathFire(mouth, aim, width, height, u): { tip, ball }`: `reach = 0.4·hypot(width, height)`, `e = 1 - (1 - u)²`, `tip = mouth + aim·reach·e`, clamped inside the frame (the ball may still spill past the edge), `ball = { tip, r: r0 + (0.35·height - r0)·u² }` with `r0 = 0.5·mouth.r`.
- Controller: `face` is true in CHARGING, VANISH and VANISHED (it was CHARGING only). While `turn < 0.1` the worker keeps the last direction (a near-zero normal has no reliable direction). With the gradients-only fallback the stream draws a quarter of its blobs. In camera mode the worker stops running the face model after the charge; in side mode it keeps the mouth and the aim (smoothed) following the head.
- Draw, side mode: a tapered flame stream (blobs from 0.3·mouth.r at the mouth to 0.5·ball.r at the tip) and the ball (`drawFire`) at the tip; VANISH uses `u = flight`, VANISHED and REAPPEAR `u = 1`; REAPPEAR fades both with `burn`; the end puffs rise from the ball; no frame haze.

### Jet and burst (supersedes the burn)
- Step: `{ face, charge, jet, flight, burst, smoke, puffMs }`. CHARGING: face, `charge = ramp(e, 1000)`. VANISH: `jet = ramp(e, 800)`, `flight = clamp((e - 800) / 600)`, `burst = clamp((e - 1400) / 1100)`, face while `e < 1400`. VANISHED: jet, flight, burst 1, face off. REAPPEAR: `smoke = max(0, 1 - e/1500)`, `puffMs = e` under 700, else null. IDLE: all off.
- `autoEndMs("fireball") = 0`: VANISHED goes straight to REAPPEAR.
- `breathFire(mouth, aim, w, h, u)`: reach `0.2·hypot(w, h)·(1 - (1-u)²)`, tip clamped in frame, ball `r0 + (0.12·h - r0)·u²`, `r0 = 0.5·mouth.r`.
- `edgePoint(from, dir, w, h)`: where the ray from `from` along `dir` leaves the frame; `from` for a zero `dir`.
- `detachedBall(start, end, h, u)`: centre `start + (end - start)·u²`, `r = start.r + (0.2·h - start.r)·u`.
- `burstFrame(centre, p)`: `{ x, y, r: centre.r·(1 + 2p), alpha: 1 - p }`, alpha 0 from p = 1.
- Side mode: jet (stream + ball) while `flight = 0`; the ball flies from the jet tip to `edgePoint(tip, aim)` as the jet fades; then it bursts there. Camera mode: the ball swells at the mouth (`r = mouth.r·(0.5 + jet)`), flies at the camera (`fireballBall` from `1.5·mouth.r`), then bursts full screen (flash fading with `1 - burst`). Smoke puffs rise from the burst.
- Accepted: REAPPEAR keeps its shared 2000 ms, so the last 0.5 s after the smoke draws nothing; a camera resize mid-cast resets the aim, so that cast ends as a full-screen burst.
- Sound (`fireball` cue, 2.5 s): roar `{0, flap, 0.8, gain 0.5}`, whoosh `{0.8, flap, 0.6, gain 0.4}`, boom `{1.4, flap, 1.0, gain 0.9}`, 20 crackles inside 1.4 to 2.5 s.

## Test plan
- Controller (jet and burst): VANISH 400 jet 0.5; 1100 flight 0.5; 1399 face on; 1400 face off; 1950 burst 0.5; VANISHED all done; REAPPEAR 750 smoke 0.5; puffMs at 699, none at 700. `autoEndMs("fireball")` 0.
- `mouthAnchor` on 1000x500 with 13 at (0.5, 0.58), 14 at (0.5, 0.62), 61 at (0.45, 0.6), 291 at (0.55, 0.6): `{ x: 500, y: 300, r: 100 }`. 477 points: null.
- `fireballBall` on 800x600, origin `{ 100, 150, 187.5 }`: u 0 gives the origin; u 0.5 gives `{ 200, 200, 375 }`; u 1 gives `{ 400, 300, 750 }`.
- `emberFrame`, mouth (500, 300), start (800, 300): age 250 gives (725, 300), alpha 0.5; age 500 null.
- Machine with `autoEndMs` 3000, VANISHED entered at 3650: 6649 still VANISHED, 6650 REAPPEAR. Release at 3700 and a gesture from 4000: 4999 VANISHED, 5000 REAPPEAR. `autoEndMs` null: no change (existing tests stay green).
- `canStart` (face only), `crowSound` window map and plans (`fireballCharge` is one rumble at 0 s, 1.0 s long; `fireball` has the 3 roars and 20 crackles inside 2.5 s), `gesture` RECORDED, `popupView` JUTSUS.
- Hand checks in a call: `face avg` and `fire avg` in the debug overlay, 30 fps during the burn; glow on the lips with the hands near the mouth; the ball fills the frame only near the end of the flight; what the other side sees (video encoder blockiness on big fire).

## Open questions
None.
