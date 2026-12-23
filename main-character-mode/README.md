# Main Character Mode

Eight hand-gesture superpowers for your webcam in Google Meet and Zoom web calls. Each one makes you vanish in its own way.

## Install

1. Unzip `main-character-mode.zip` somewhere permanent. Chrome loads it from that folder every time.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `main-character-mode` folder.
4. Reload any Meet or Zoom tab that was already open.

The practice room opens by itself. Click the toolbar icon to return to it.

## In a call

1. Turn on your camera. A yellow star button appears; drag it anywhere. Only you can see it.
2. Click it, choose **Save empty background**, and step out of frame until the countdown finishes. Do this before you join: people in the call would see you step away.
3. Make a gesture, click a power, or use a shortcut. Use any power again to come back.

| Shortcut | Power | Gesture |
| --- | --- | --- |
| Alt+Shift+1 | Optic Blast | V sign beside your eyes |
| Alt+Shift+2 | Iron Monarch | Two fists together under your chin |
| Alt+Shift+3 | Portal | Draw a full circle with one finger |
| Alt+Shift+4 | Mind Fade | One finger to your temple |
| Alt+Shift+5 | Claw Slash | Three fingers up, pinky down |
| Alt+Shift+6 | Bifrost | One fist above your forehead |
| Alt+Shift+7 | The Snap | Snap your fingers |
| Alt+Shift+8 | Gold Rings | Both open palms |

Alt+Shift+0 comes back instantly, B saves the background, G turns gestures on or off, P opens the panel. On a Mac, Alt is Option. Shortcuts work while the call tab is focused.

## Good to know

- **Zoom:** join from the browser. An extension cannot reach the Zoom desktop app.
- **Turn off the call's own background blur or effects.** They run after this extension and may fight it.
- **Keep the camera still** after saving the background. The panel warns you if it moves. Lighting changes are corrected.
- **Vanishing hides your picture, not your sound.** Mute yourself separately.
- The saved background lives in that tab's memory and is gone when you close or reload it.

## Privacy

Everything runs in your browser. MediaPipe, its models and all effects are inside this folder, and the extension's own pages are forbidden from connecting anywhere else. MediaPipe's built-in usage logging has been removed. Only your settings and the button position are stored.

## Files

`content/camera-hook.js` swaps the camera, `engine/` draws the effects, `tracker/` runs MediaPipe, `shared/gestures.js` recognises gestures, `practice/` is the practice room. After editing `shared/powers.js`, run `build.sh` next to this folder.

This project is MIT. MediaPipe is Apache-2.0; see `vendor/mediapipe/LICENSE` and `NOTICE`.
