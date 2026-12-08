# vanishcam

Personal Chrome extension (MV3, loaded unpacked) that swaps the Google Meet camera feed for a processed one: hand seal, red eyes, crows, empty room. Plan and decisions: `docs/plans/vanish-jutsu.md`.

## Commands
- Test: `npx vitest run` (single file: `npx vitest run test/<file>.test.ts`)
- Type-check: `npx tsc --noEmit`
- Lint: none
- Build: `node scripts/build.mjs`, then load `dist/` in `chrome://extensions` (developer mode, Load unpacked)

## Layout
- `src/core/`: pure modules, no browser APIs, unit-tested under Node.
- `src/page/`: MAIN-world glue on meet.google.com. Browser-only, checked by hand in a real call.

## Git
- Base branch `main`. Plans in `docs/plans/`.

## Escalate
- New dependencies beyond typescript, esbuild, vitest, @types/chrome, @mediapipe/tasks-vision.
- Anything that publishes the extension.
