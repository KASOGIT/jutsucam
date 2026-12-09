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
Developer, 2026-12-09:
- The recommendation: prism G1, dust technique c.
- The aim is read in a 300 ms window right after the charge (S2), so all 4 corners can be reached.
- With no direction read, the cube goes to the top corner farthest from the hands: `aimCorner` with a null dir and no last corner.
- After a 200 ms white flash, the path is filled with a dark void.

## Spec
- Look, from the developer's reference (2026-12-09):
  - **Cube in the hands:** a clear glass cube with pale white faces at low alpha. The edges are thin and bright white, and the faces nearest the camera are a little brighter. At its center a bright white glowing core (a radial gradient, white at the center to 0) grows with the charge.
  - **Extended prism:** a long translucent box in pale cyan-white (about `rgb(220, 240, 255)`, faces at 0.25 to 0.35 alpha) with soft, slightly blurred edges. A bright white streak runs along its axis from the hands to the corner, brightest near the hands and fading toward the far end. The far end looks rounded and soft rather than sharp.
  - All of it is drawn with `lighter` over the frame, and the person stays visible through the cube.
- New jutsu `dustCube`, label "Dust cube". `canStart` needs hands and the segmenter. `autoEndMs("dustCube")` = 800.
- Timeline:
  - CHARGING 1000 ms: a small glowing translucent white cube grows between the hands, scale 0 to 1.
  - VANISH 2500 ms:
    - aim 0 to 300 ms;
    - extend 300 to 900 ms: the far face reaches the corner;
    - flash 900 to 1100 ms;
    - dust 1100 to 2500 ms.
  - VANISHED: 800 ms, the void holds.
  - REAPPEAR 2000 ms: the void fades over the live frame by 1200 ms, and the prism fades out with it.
- `src/core/dustCube.ts`:
  - `createDustCubeController().update(state, tMs)` returns `{ hands, segmenter, cube, aim, extend, flash, dust, void }`. Examples: CHARGING 500 gives cube 0.5; VANISH 299 gives aim true; VANISH 600 gives extend 0.5; VANISH 1800 gives dust 0.5; REAPPEAR 600 gives void 0.5.
  - `pointDirection(hands, width, height): Point | null` is the unit mean of wrist 0 to knuckle 9 over the hands seen. Both hands pointing up give `{0, -1}`; opposed hands give null.
  - `aimCorner(from, dir, width, height, last): Corner` picks the corner with the highest cosine, and keeps `last` unless another corner wins by more than 0.1. For example, 800x600 from (400, 450) with dir (-1, -1) gives topLeft.
  - `prismVertices(anchor, corner, u, roll)` returns 8 points. `CUBE_EDGES` lists 12 edges, 3 per vertex. At u 1 the far face is centered on the corner.
  - `convexHull(points)` returns the hull.
  - `pathMask(hull, w, h, out?)` gives 1 inside and 0 outside.
  - `dustTimes(path, w, h, from, to, noise, out?)`: when each mask pixel turns to dust, sweeping from the hands to the corner with noise.
  - `dustAlpha(times, s, out?)` gives 0 outside the hull and 255 inside at s 1.
  - `spawnMotes(times, w, h, count, rand)` spawns the motes, and `moteFrame(mote, ageMs)` returns null after a mote's life.
- Worker:
  - Its own `createBladeAnchor` instance; the prism drawn as glowing edges plus translucent faces under `lighter`.
  - The void and dust drawn on one layer, with the person cut out on top (the `cutOut` compositing).
  - A `dustMs` / `dustLite` timer at 8 ms.
- Sounds:
  - `dustCubeCharge`: a rumble, 1 s.
  - `dustCube` (2.5 s): a whoosh at 0.3 s, a boom at 0.9 s, 30 crackles from 1.1 to 2.5 s.
  - `dustCubeEnd`: a rumble, 0.5 s.

## Test plan
`test/dustCube.test.ts` covers:
- the controller at each phase boundary, including 0, 1 ms before each boundary and 1 ms after;
- `pointDirection`: up, opposed, one hand, none;
- `aimCorner`: each of the 4 corners, hysteresis kept at a 0.05 margin and switched at 0.15, null dir keeps last;
- `prismVertices`: 8 points, the edge graph degree 3, the far face at the corner at u 1 and at the hands at u 0;
- `convexHull` of a square with an inner point;
- `pathMask` inside, outside and on the border;
- `dustTimes` ordered from the hands to the corner;
- `dustAlpha` at s 0 and s 1;
- `moteFrame` before and after its life.

Extended tests: `canStart`, `RECORDED`, `JUTSUS`, `autoEndMs`, and the sound windows and plans.

## Open questions
None.
