# Dust cube jutsu

## Question
A Reddit comment asked for a particle-style jutsu: a glowing white cube made in the hands that extends out to a corner of the screen. Build it as a new recorded jutsu, "Dust cube".

Fixed by the developer (2026-12-09):
- The cube forms between both hands during the charge.
- It extends toward the screen corner the hands point to.
- The room inside its path turns to dust: white particles drift away, the person stays on top. Then the room comes back.
- It ends by itself, like Fireball.

## Constraints
- Registration points (same list as `hologram-jutsu.md`):
  - `JutsuId` in `settings.ts`, `canStart` in `clones.ts`, `RECORDED` in `gesture.ts`, `JUTSUS` in `popupView.ts`.
  - The sound cues in `crowSound.ts` and `FILE_GAIN` in `micMix.ts`.
  - The popup card and its row.
  - In the worker: `CUES`, `CHARGE_CUES`, `JUTSU_SHORT`, the gesture guard, the draw dispatch, the debug label, the IDLE and resize resets, the sound file list and `needHands`.
  - Plus `autoEndMs` in `fireball.ts`, and the README and CLAUDE.md sound lists.
- Hand anchoring: reuse `createBladeAnchor` (`blade.ts:132`). It gives the midpoint between clasped hands, holds through 300 ms of lost hands, then null.
- Timing: the shared state machine runs a 1000 ms charge, VANISH 2500 ms and REAPPEAR 2000 ms. `autoEndMs` ends VANISHED by itself.
- `poseDistance` (`gesture.ts:42`) accepts the recorded pose only within 30 degrees of tilt. A direction frozen during the charge therefore reaches only about 2 corners.
- Budget: 33 ms a frame, of which the hands take about 16 ms. The main ctx is CPU raster, so no full-resolution `getImageData` per frame. Lite mode above 8 ms of drawing, like `fireLite` and `holoLite`.
- No 3D code exists yet. A small pure projection module in `src/core`.
- No new dependency, no franchise name or art, sounds generated in `crowSound.ts`.

## Options
| Decision | Options | Pick |
|---|---|---|
| Direction | A: mean of wrist 0 to knuckle 9 over both hands. B: wrist 0 to fingertip 12 (noisy when the fingers curl). Corner by highest cosine to the anchor-to-corner vectors, or by quadrant sign (flips near the axes) | A + cosine, hysteresis 0.1 |
| When to read it | S1: freeze at the end of the charge (seal held, about 2 corners reachable). S2: a 300 ms aim window at the start of VANISH, when the seal is no longer required (all 4 corners) | S2 |
| Geometry | G1: a prism whose near face stays at the hands while the far face slides to the corner and widens. G2: a detached cube flying to the corner (the path is not enclosed) | G1, the path is the convex hull of its 8 projected vertices |
| Dust | a: color-sampled grid, about 5,000 cells at 720p, 5 to 10 ms. b: a noise dissolve over the path at 256x144, about 1 ms, blobby. c: b plus white motes (600, 150 in lite mode). WebGL rejected (pattern deviation) | c, an estimated 3 to 5 ms, no `getImageData` |
| Fill after the dust | Empty-room plate (the same room, nothing seems gone, needs `ready.plate`). White glow (hides the white motes). Dark void | A 200 ms white flash, then a dark void |

## Recommendation
Prism G1 aimed in an S2 window, dust technique c, a dark void after a white flash. The person cutout stays composited on top for the whole effect.

## Decision
Developer, 2026-12-09 (first round, superseded):
- Prism G1, dust technique c, aim read 300 ms after the charge, top far corner by default, 200 ms flash then a dark void.

Developer, 2026-12-09 (second round, after the first live build; replaces the first round):
- No aim and no prism. The cube is thrown like the fireball but stays a cube: it flies from the hands to the screen and grows until the person is in its middle.
- Its middle then explodes in a white flash, and everything inside the cube, the person included, crumbles to dust over a dark void. The person comes back when the void fades.
- Look: white glass with pale pink edges and a big white core (the anime reference frames). While charging, glowing arcs orbit the cube and sparkles drift around it (the live-action reference frames), in the same white and pink.
- The segmenter is no longer needed: the person goes with the room, so nothing is cut out.

Developer, 2026-12-09 (third round, adds to the second):
- The person stays gone after the dust: no auto end. The void fades into the empty room (the captured plate, full frame), which holds until the gesture is recast.
- On recast, the cube reforms around where the person was and breaks into glass pieces that burst outward, spinning and fading, revealing the live frame. With sounds.

## Spec
- Look:
  - **Cube:** a clear glass cube seen at a tilt, faces `rgba(255, 240, 248)` at 0.06 to 0.12 alpha, thin edges near white with a pink tint (`rgb(255, 225, 240)`) and a pink glow while small. A bright white radial core sits at its center, growing with the charge.
  - **Charge extras:** two thin glowing arcs orbit the cube on tilted ellipses, and about 24 small sparkles drift around it, all in white and pink under `lighter`.
  - **Boom:** a white cloudy ball (overlapping radial gradients) fills the cube, plus a full-frame flash.
  - **Dust:** inside the cube's outline the frame crumbles from the middle outward into white motes over a dark void; the cube's edges fade as it crumbles.
- `dustCube`, label "Dust cube". `canStart` needs hands and the plate. `autoEndMs("dustCube")` = null (VANISHED waits for the gesture).
- Timeline:
  - CHARGING 1000 ms: the cube grows between the hands, scale 0 to 1, with the arcs and sparkles.
  - VANISH 2500 ms:
    - throw 0 to 600 ms: the cube flies from the hands to the person's middle and grows to enclose head and torso (ease-out);
    - boom from 600 ms: the white ball grows by 900 ms; the flash fades from 1 at 600 to 0 at 800 ms;
    - dust 900 to 2300 ms;
    - the edges fade with the dust.
  - VANISHED, until the recast: the void fades into the full-frame plate over 800 ms.
  - REAPPEAR 2000 ms: the cube reforms around the landed pose over the plate by 500 ms; at 600 ms it shatters with a 150 ms flash, the live frame returns, and the glass pieces burst outward over 1000 ms.
- `src/core/dustCube.ts`:
  - `createDustCubeController().update(state, tMs)` returns `{ hands, cube, throw, boom, flash, dust, void, room, shatter }`; room and shatter are 0 unless stated.
    - IDLE: all 0, hands false.
    - CHARGING: hands true, cube = ramp(e, 1000). CHARGING 500 gives cube 0.5.
    - VANISH: hands false, throw = ramp(e, 600), boom = ramp(e - 600, 300), flash = 0 before 600 then 1 - ramp(e - 600, 200), dust = ramp(e - 900, 1400), cube = 1 - dust, void 1. VANISH 300 gives throw 0.5; 750 gives boom 0.5; 700 gives flash 0.5; 1600 gives dust 0.5.
    - VANISHED: cube 0, throw 1, boom 1, flash 0, dust 1, room = ramp(e, 800), void 1 until room reaches 1, then 0 (the room fades in over the full void, so the person never shows through; developer, 2026-12-09). VANISHED 400 gives room 0.5 and void 1.
    - REAPPEAR: throw 1, boom 1, dust 1, void 0; before 600 ms cube = ramp(e, 500) and room 1; from 600 ms cube 0, room 0, flash = 1 - ramp(e - 600, 150), shatter = ramp(e - 600, 1000). REAPPEAR 250 gives cube 0.5; 1100 gives shatter 0.5.
  - `cubeTarget(anchor, width, height): Anchor`: x = anchor.x clamped to [0.3w, 0.7w], y = anchor.y - 0.15h clamped to [0.35h, 0.65h], r = 0.55h (half side; 0.42h left the sides of the person showing, developer 2026-12-09). 800x600 from (400, 450) gives (400, 360, 330).
  - `throwAnchor(from, to, u)`: x, y and r eased from `from` to `to` by 1 - (1 - u)^3. u 0 gives from, u 1 gives to, u 0.5 is 0.875 of the way.
  - `cubeVertices(center, spin)`: 8 projected points of a cube of half side r, tilted forward and turned by spin; 0-3 the front ring, 4-7 the back ring, so `CUBE_EDGES` (12 edges, 3 per vertex) still applies. Their mean is the center; each is within r times the square root of 3 of it.
  - `sparkleFrame(i, tMs)`: `{ angle, radius, alpha }`, deterministic, radius in [1.2, 1.9] (share of the cube's half side), alpha in [0, 1].
  - `convexHull`, `pathMask`, `dustAlpha`, `spawnMotes` and `moteFrame` stay.
  - `shatterShards(hull, center, perEdge, rand)`: hull.length times perEdge triangles fanned from the center, each `{ x, y, points, vx, vy, spin }` with points relative to its centroid (x, y) and a velocity pointing away from the center, 0.6 to 1.2 times the hull's mean radius per second.
  - `shardFrame(shard, ageMs)`: `{ x, y, angle, alpha }` moved by the velocity, turned by spin, alpha 1 - age/1000; null before 0 and from 1000 ms.
  - `dustTimes(path, w, h, center, noise, out?)`: each path pixel's distance from the center over the farthest path pixel's, blended with noise; Infinity outside.
- Worker: its own `createBladeAnchor`; the anchor is read only during CHARGING and frozen. The spin freezes when the throw ends, so the dust outline matches the cube. The void layer is drawn at grid size, with no cutout. A `dustMs` / `dustLite` timer at 8 ms; lite mode draws 150 motes, 8 sparkles and no glow.
- Sounds:
  - Developer, 2026-12-09 (second pass): no electric sound (no crackles, no buzz); something charging and growing, a flash at the explosion, a ninja-style return. Original sounds only, never a copy of a show's audio; the user may drop their own files in `sounds/`.
  - Synth kinds: `charge` (a swelling rush: band-passed noise whose band sweeps from 2 x `pitch` to 8 x `pitch` over a soft sine sweeping from `pitch` to 2 x `pitch`, louder as it grows), `flash` (a light, bright flash: high-passed noise and a soft high ping falling from 2400 to 1200 Hz, no low boom; developer: no "poof" at the explosion), `glass` (a ringing ping at `pitch` with an inharmonic partial).
  - `dustCubeCharge` (1 s): charge `{at 0, duration 1, pitch 110, gain 0.35}`.
  - `dustCube` (2.5 s): charge `{at 0, duration 0.6, pitch 220, gain 0.45}`, flash `{at 0.6, duration 0.5, gain 0.7}`, a dust flap `{at 0.9, duration 1.4, gain 0.25}`. No crackle.
  - `dustCubeEnd` (1.6 s): charge `{at 0, duration 0.6, pitch 165, gain 0.3}` as the cube reforms; at 0.6 s a puff flap `{at 0.6, duration 0.35, gain 0.6}`, 16 glass pings from 0.6 to 1.5 s (pitch 1800 to 4800 Hz, 0.3 to 0.6 s each), a dust flap `{at 0.75, duration 0.8, gain 0.25}`. No crackle.

## Test plan
`test/dustCube.test.ts` covers:
- the controller at each phase boundary;
- `cubeTarget` with its example and its clamps;
- `throwAnchor` at u 0, 0.5 and 1;
- `cubeVertices`: 8 points, edge degree 3, mean at the center, distance bound, and spin changing the points;
- `sparkleFrame`: deterministic and in range;
- `convexHull`, `pathMask` (as before);
- `dustTimes` from the middle outward, Infinity outside;
- `dustAlpha` at s 0 and 1, motes.

- `shatterShards` count, outward velocity, centroids; `shardFrame` motion, fade and life.

Extended tests: `canStart` (hands and plate), `autoEndMs` null, and the sound plan timings.

## Open questions
None.
