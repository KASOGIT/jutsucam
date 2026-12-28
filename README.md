<img src="src/icons/icon128.png" width="96" alt="JutsuCam logo">

# JutsuCam

Chrome and Firefox extension that turns hand gestures into effects on your camera in Google Meet, Discord and Microsoft Teams (web apps, in Chrome or Firefox). Everything runs locally in the browser: no server, no virtual camera.

| Jutsu | Trigger | Effect |
|---|---|---|
| Crow vanish | Tiger seal, or your own recorded gesture | Red eyes, a burst of crows, then the empty room. The same gesture brings you back. |
| Shadow clones | Recorded gesture | Copies of you appear around you. Charm mode (popup) turns them pink, wrapped in drifting clouds, with hearts popping around them. |
| Lightning blade | Recorded gesture | Lightning gathers between your hands, then follows your raised hand. |
| Substitution | Recorded gesture | A puff of smoke, and a log drops in where you were sitting. The same gesture brings you back. |
| Fireball | Recorded gesture | Fire gathers at your mouth, then a jet of flame shoots the way your head points. The fireball at its tip breaks off and bursts at the edge of the frame; face the camera and it bursts on the screen. Ends by itself in smoke. |
| Hologram | Recorded gesture | You turn into a quiet, hollow projection: a dark silhouette with a jagged outline split into green and rainbow, deep rainbow colors rising from below, white cloud emblems on the body, violet ringed eyes, the room dimmed. Stays until any gesture ends it. |
| Dust cube | Recorded gesture (empty room captured) | A glass cube with a white core forms between your hands, circled by glowing arcs and sparkles. It flies at the screen and lands around you, its core bursts in a white flash, and you crumble to dust, leaving the empty room. Recast the gesture: the cube reforms and shatters into glass pieces, and you are back. |
| Vortex vanish | Recorded gesture (empty room captured) | A red lacquer spiral mask forms on your face, then you twist into a vortex around your left eye and are pulled into it, leaving the empty room. Recast the gesture to come back. |
| Reaper seal | Recorded gesture (empty room captured) | The room turns to a teal night with ghost flames and gold bead strands. A giant horned oni rises behind you holding its white veil open; ten hands reach out of the veil, grab your soul and pull it up in a blue spiral as you turn grey and vanish. Recast and the oni opens its veil again, your soul descends and you form from it. |

| Crow vanish | Shadow clones |
|---|---|
| <img src="docs/media/crow-vanish.gif" alt="Crow vanish: red eyes, crows, then the empty room"> | <img src="docs/media/shadow-clones.gif" alt="Shadow clones: copies appear on each side"> |
| **Lightning blade** | **Substitution** |
| <img src="docs/media/lightning-blade.gif" alt="Lightning blade: lightning between the hands, then in the raised hand"> | <img src="docs/media/substitution.gif" alt="Substitution: a puff of smoke, then a log where the user sat"> |
| **Fireball** | **Shadow clones, charm mode** |
| <img src="docs/media/fireball.gif" alt="Fireball: fire gathers at the mouth, then a fireball bursts on the screen"> | <img src="docs/media/charm-clones.gif" alt="Charm mode: rose-tinted clones behind a bank of pink clouds, with glossy hearts floating up and bursting"> |
| **Hologram** | **Dust cube** |
| <img src="docs/media/hologram.gif" alt="Hologram: a dark silhouette with a glowing rainbow outline, violet ringed eyes and a cloud emblem"> | <img src="docs/media/dust-cube.gif" alt="Dust cube: a glass cube closes around the user, who turns to dust, then reappears as the cube shatters"> |
| **Vortex vanish** | **Reaper seal** |
| <img src="docs/media/vortex-vanish.gif" alt="Vortex vanish: a red lacquer spiral mask forms, then the user twists into a vortex around a spinning red eye and is pulled into it, leaving the empty room"> | <img src="docs/media/reaper-seal.gif" alt="Reaper seal: a horned oni rises holding its white veil open, hands reach out of it and pull a glowing blue soul away as the user vanishes"> |

<img src="docs/media/popup.png" width="320" alt="JutsuCam popup: Jutsus tab with Crow vanish open">

## Install

**Chrome** (or any Chromium browser: Edge, Brave, Arc): install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/jutsucam/fdcmdbdpojajjldjgigiibbblhccneml), then pin JutsuCam from the puzzle icon and reload your Meet, Discord or Teams tab. It updates itself.

**Firefox** 130 or later: install it from [addons.mozilla.org](https://addons.mozilla.org/firefox/addon/jutsucam/), then reload your Meet, Discord or Teams tab. It updates itself. Firefox has no insertable streams, so the camera goes through a canvas there, which can cost some frame rate.

The store versions can trail the latest release by a few days while Google and Mozilla review them. For the newest one, download the package from [Releases](https://github.com/KASOGIT/jutsucam/releases/latest) (no Node.js or terminal needed):

**Chrome, from a release**

1. Download `jutsucam-chrome-vX.Y.Z.zip` and unzip it into a folder you will keep (for example `Documents/jutsucam`).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped folder.
4. Pin JutsuCam from the puzzle icon in the toolbar, then reload your Meet, Discord or Teams tab.

**Firefox, from a release**

1. Download `jutsucam-firefox-vX.Y.Z.zip` (do not unzip it).
2. Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick the zip.

Firefox removes a temporary add-on when it closes, so load it again after a restart.

### Build from source

Requires Node.js (22.18 or later for the Firefox build).

```sh
git clone https://github.com/KASOGIT/jutsucam.git
cd jutsucam
npm install
npm run build
```

`npm run build` downloads the models and font into `models/` and `fonts/` (each checked against a sha256), then bundles the extension into `dist/`: load that folder with **Load unpacked**. For Firefox, `npm run build:firefox` writes `dist-firefox/`: load its `manifest.json` as a temporary add-on.

## Update

**From the Chrome Web Store or addons.mozilla.org:** nothing to do, the browser updates it. In Chrome, moving from a release folder to the store version starts fresh: it is a separate extension, so record your gestures again (and remove the unpacked one so they do not both run).

**From a release:** download the new zip and unzip it over the same folder (replace the old files), press the reload arrow on JutsuCam's card in `chrome://extensions`, then reload your call tab. In Firefox, load the new zip as a temporary add-on.

**From source:** run `npm run update` (it pulls, installs and rebuilds `dist/`; for Firefox run `npm run build:firefox` after it), then reload the extension and your call tab.

Keep the same folder and do not remove the extension: your recorded gestures, room photo and settings are kept across updates, and removing the extension deletes them.

## Use

1. Join a Meet call, a Discord call on discord.com, or a Teams call in Chrome or Firefox, with your camera on. Teams works on teams.microsoft.com, teams.cloud.microsoft and teams.live.com. The Discord and Teams desktop apps are not supported: browser extensions do not run in them.
2. Open the extension popup.
   - **Room**: take a photo of the empty room. Crow vanish and substitution need it.
   - **Jutsus**: record a gesture for each jutsu. The popup counts down 3 seconds, then records for 2 seconds. **Add a step** chains up to 3 poses into one gesture: make them in order, at most 1.5 seconds apart. If the first pose is also another jutsu's gesture, move on within half a second or that jutsu starts.
   - **Settings**: sound, volume, debug overlay.
3. Make the gesture. Make it again to end the effect (the fireball ends by itself).

Sounds are generated. To use your own, put `vanish.mp3`, `reappear.mp3`, `clones.mp3`, `clonesPop.mp3`, `blade.mp3`, `bladeEnd.mp3`, `substitution.mp3`, `substitutionEnd.mp3`, `fireballCharge.mp3`, `fireball.mp3`, `fireballEnd.mp3`, `hologram.mp3`, `hologramEnd.mp3`, `dustCubeCharge.mp3`, `dustCube.mp3`, `dustCubeEnd.mp3`, `vortexCharge.mp3`, `vortex.mp3`, `vortexEnd.mp3`, `reaperCharge.mp3`, `reaper.mp3` or `reaperEnd.mp3` in `sounds/` before building. Use only audio you have the rights to.

## Develop

```sh
npx vitest run      # tests
npx tsc --noEmit    # type-check
```

- `src/core/`: pure logic, unit-tested under Node.
- `src/page/`: content scripts on the call sites (Meet, Discord, Teams) that swap the camera track.
- `src/engine/`: extension iframe and worker that run the models and draw the frames.
- `src/popup/`: the popup.

Design notes and decisions: `docs/plans/vanish-jutsu.md`.

## Credits

- Hand-sign model: [Kazuhito00/NARUTO-HandSignDetection](https://github.com/Kazuhito00/NARUTO-HandSignDetection) (MIT).
- Hand, face and segmentation models: [MediaPipe](https://ai.google.dev/edge/mediapipe) (Apache-2.0).
- Font: [Space Grotesk](https://github.com/floriankarsten/space-grotesk) (OFL).

The models and the font are downloaded at build time, not stored in this repo.

Fan project, not affiliated with or endorsed by the Naruto rights holders.

## License

MIT
