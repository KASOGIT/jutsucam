# Chrome Web Store listing

Copy for the developer dashboard. Keep franchise and character names out of every field.

## Store listing

**Name**: JutsuCam

**Summary** (132 chars max):
Hand gestures trigger live camera effects in Google Meet, Discord and Teams: vanish in crows, clone yourself, throw lightning.

**Description**:

Make a hand gesture on camera and something happens, live, for everyone on the call.

Effects:
- Crow vanish: red eyes, a burst of crows, then only the empty room is left. The same gesture brings you back.
- Clones: copies of you appear on each side. Charm mode turns them pink with clouds and hearts.
- Lightning blade: lightning gathers between your hands, then follows your raised hand.
- Substitution: a puff of smoke and a log drops in where you sat.
- Fireball: fire gathers at your mouth, then a flame jet shoots where your head points.
- Hologram: you turn into a glowing, hollow projection.
- Dust cube: a glass cube lands around you and you crumble to dust.
- Vortex vanish: you twist into a spiral and get pulled out of the frame.
- Reaper seal: the room goes dark, a horned spirit rises behind you and pulls your soul away.

How it works:
1. Open the popup and record your own gesture for each effect (3 seconds to get in pose, 2 seconds to hold it).
2. For the vanish effects, capture a photo of your empty room once.
3. In a call, make the gesture. Any gesture ends a running effect.

Pause switch: one click turns every effect off for a serious call. Your camera goes out untouched, and the toolbar shows OFF.

Privacy: everything runs on your computer. Hand and face detection use models bundled in the extension. No server, no account, no analytics, no video leaves your browser.

Works in Google Meet, Discord and Microsoft Teams in the browser. No virtual camera, nothing to install outside the browser.

Open source (MIT): https://github.com/KASOGIT/jutsucam

**Category**: Fun
**Language**: English

## Graphics (docs/store/)
- Icon 128x128: src/icons/icon128.png
- Screenshots 1280x800: 1-crow-vanish.png, 2-clones.png, 3-lightning.png, 4-fireball.png, 5-popup.png
- Small promo tile 440x280: promo-440x280.png

## Additional fields
- Homepage URL: https://github.com/KASOGIT/jutsucam
- Support URL: https://github.com/KASOGIT/jutsucam/issues

## Privacy practices
- **Single purpose**: Adds gesture-triggered visual effects to the user's own camera feed in video calls on Google Meet, Discord and Microsoft Teams web.
- **storage justification**: Saves the user's effect settings and the hand gestures they record, on their device.
- **Host permission justification**: The content scripts hook the camera stream on these call sites only, to draw the effects on the user's own video before the call sends it. No other site is accessed.
- **Remote code**: No. All scripts, WebAssembly and models are packaged in the extension. `wasm-unsafe-eval` in the CSP runs the bundled WebAssembly of MediaPipe and ONNX Runtime.
- **Data usage**: tick nothing collected. Certify: no selling or transfer to third parties, no use unrelated to the single purpose, no use for creditworthiness or lending.
- **Privacy policy URL**: https://github.com/KASOGIT/jutsucam/blob/main/PRIVACY.md

## Distribution
Public, all regions, free.

## Notes for reviewers (if asked)
- The MAIN-world content script (`hook.js`) wraps `getUserMedia` on the call sites so the call receives the processed camera track. It sends nothing over the network.
- `engine.html` is a web-accessible extension page embedded as a hidden iframe on the call sites. It runs the detection models in a worker, isolated from the page.
