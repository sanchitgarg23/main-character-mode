# Main Character Mode

A Chrome extension that gives your webcam eight superpowers in Google Meet and Zoom web calls. Make a hand gesture, and you vanish from the call in style.

![All eight powers playing on a cartoon stand-in](docs/powers.gif)

| | Power | Gesture | How you vanish |
| --- | --- | --- | --- |
| 1 | Optic Blast | V sign beside your eyes | Beams fire from your eyes and burn you out of frame |
| 2 | Iron Monarch | Two fists together under your chin | A steel mask forges on, then green fire takes you |
| 3 | Portal | Draw a full circle with one finger | A ring of sparks swallows you and snaps shut |
| 4 | Mind Fade | One finger to your temple | Psychic ripples pull you apart |
| 5 | Claw Slash | Three fingers up, pinky down | Three slashes cut you to ribbons |
| 6 | Bifrost | One fist above your forehead | A rainbow beam pulls you into the sky |
| 7 | The Snap | Snap your fingers | You crumble to ash |
| 8 | Gold Rings | Both open palms | Ten rings tighten and squeeze you to light |

Every power also has a shortcut (Alt+Shift+1 to 8) and a button in the call. Use any power again to come back.

## Install

1. Download `main-character-mode.zip` from [Releases](../../releases/latest) and unzip it somewhere permanent.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `main-character-mode` folder.

The practice room opens by itself. The [user guide](main-character-mode/README.md) covers calls, shortcuts and tips.

![The practice room, with a card for each gesture](docs/practice-room.png)

## How it works

- **Camera swap.** A script in the page wraps `getUserMedia`, so the call receives a processed track. While no power is active, frames pass through untouched.
- **Tracking.** MediaPipe hand, face and segmentation models run in a hidden extension frame, off the call's main thread and outside the page's security policy.
- **The vanish.** You save your empty room once. Each effect blends from the live camera to that saved background, which is corrected as the lighting changes.
- **Effects.** One WebGL2 shader per power, GPU particles, and a steel mask drawn on your live face mesh.

## Privacy

Everything runs in your browser. MediaPipe and its models are bundled, the extension's own pages are blocked from connecting anywhere else, and MediaPipe's built-in usage logging has been removed.

## Status

Runs in Google Meet. On Zoom it has been checked on the web client's live join page, but not yet in a live call. It cannot work in the Zoom desktop app.

## Development

There is nothing to install or compile. Edit `main-character-mode/`, reload it in `chrome://extensions`, then:

```bash
node tests/gestures.mjs   # gesture recognition checks
./build.sh                # refresh the generated file and rebuild the zip
```

## Licence

MIT, see [LICENSE](LICENSE). The bundled [MediaPipe](https://github.com/google-ai-edge/mediapipe) files in `main-character-mode/vendor/mediapipe` are Apache-2.0, with their own [LICENSE](main-character-mode/vendor/mediapipe/LICENSE) and [NOTICE](main-character-mode/vendor/mediapipe/NOTICE).

Not affiliated with Google or Zoom.
