# Teams web

## Question
Make JutsuCam work in Microsoft Teams on the web, in Chrome, as it does on Meet and Discord. The Teams desktop app is out of reach: it cannot load Chrome extensions.

## Constraints
- A call site is one `CALL_SITES` entry plus the three manifest `matches` lists, which must equal `siteMatches()` (tested). Each origin needs its own entry.
- Teams web origins: `https://teams.microsoft.com` and `https://teams.cloud.microsoft` (Microsoft endpoint list). `https://teams.live.com` (personal accounts) serves the same app shell, but no Microsoft source lists it.
- Content scripts run in the top frame only (no `all_frames`). If Teams runs the pre-join or the call in a subframe, the hook never sees the camera.
- The hook patches the `navigator.mediaDevices` instance at `document_start` (`src/page/hook.ts:75`), not `MediaDevices.prototype`. A call through the prototype or from another realm bypasses it. Workers have no `mediaDevices`, so a worker is not a bypass.
- Teams' CSP `frame-src` allows `https:` and others but not `chrome-extension:`. Discord's allowlist does not list it either, and the engine iframe works there, so a block is unlikely. The spike settles it.
- Teams sets `require-trusted-types-for 'script'`. `src/page` has no script sink, so this has no effect.
- "Hear it myself" uses the first `<audio>` with a `sinkId` (`hook.main.ts:25`), and falls back to the default speaker.
- `docs/plans/vanish-jutsu.md:30` puts Teams out of scope. This plan reverses that.

## Options
- **A. Origins only, spike first** (the Discord pattern). Add the entries, matches, texts and tests. Low risk, about 2 h after the spike.
- **B. A plus `all_frames` and `match_origin_as_fallback`.** Every matching subframe, on Meet and Discord too, gets a hook, an engine iframe and a worker, and opaque-origin frames are rejected (`engine.ts:12`). This risks regressions on two working sites. Half a day, plus re-checking both.
- **C. Offscreen document if the iframe is blocked.** Rejected: it needs a background service worker and the `offscreen` permission, and extension messaging carries no `VideoFrame`. If the iframe is blocked, stop and re-plan (architecture escalation).

## Recommendation
A. Fall back to B, scoped to the frame the spike shows, only if spike step 1 or 2 fails.

## Decision
2026-12-09, by the developer:
- Option A, covering work, school and personal accounts on all three origins.
- The texts say "Meet, Discord or Teams".
- Spike: `/crew:feature` builds A on a branch first. The developer then runs the spike steps in a real Teams call with Console logs on and reports the `[jutsucam]` lines. Nothing merges before the spike passes. If step 1 or 2 fails, the fallback is a scoped B; if step 3 fails, stop and re-plan.

## Spec
- `CALL_SITES` gains `{ name: "Microsoft Teams", origin: "https://teams.microsoft.com" }` and `{ name: "Microsoft Teams", origin: "https://teams.cloud.microsoft" }` and `{ name: "Microsoft Teams", origin: "https://teams.live.com" }`.
- The manifest's three `matches` lists gain the same `<origin>/*` patterns. Nothing else in the manifest changes.
- The user-facing "Meet or Discord" text becomes "Meet, Discord or Teams": `src/manifest.json:5`, `src/core/capturePanel.ts:19`, `src/popup/popup.ts:218`, `README.md` (and a note that the Teams desktop app is not supported), and `CLAUDE.md:3,13`.
- `vanish-jutsu.md` records that Teams web is now in scope.

## Test plan
- `test/callSites.test.ts`:
  - accepts each of the three Teams origins;
  - rejects `https://teams.microsoft.com.evil.com`, `http://teams.microsoft.com` and `https://teams.microsoft.com/`;
  - the `siteMatches()` literal lists every pattern;
  - the manifest-equality test stays as it is.
- `test/capturePanel.test.ts`: expects the new wording.
- Spike, by hand (a local edit with no commit, Console logs on). Check the pre-join, then the call:
  1. In the DevTools context list, which frame owns the pre-join and which owns the call.
  2. `[jutsucam] mic mix on` prints. If it does not, the hook is bypassed: patch the prototype, or use B.
  3. `[jutsucam] transport:` prints, meaning the iframe is not blocked by the CSP.
  4. The remote side sees the effects. Also check pre-join to call, camera off and on, and switching devices.
  5. Sounds come through Teams' noise suppression. Check "Hear it myself".
  6. Recordings of past Meet calls are still there (shared storage).
  7. Repeat on the second origin.

## Open questions
None.

## Result
2026-12-09, developer: the call test passed ("works"). Merged as v0.0.30.
