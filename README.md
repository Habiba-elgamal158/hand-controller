# 🖐️ Hand Controller

Control things with your hand in front of a webcam, using [MediaPipe](https://ai.google.dev/edge/mediapipe) hand tracking. Six gesture modes, available in two versions.

## 🌐 Try it in your browser (no install)

**[https://habiba-elgamal158.github.io/hand-controller/](https://habiba-elgamal158.github.io/hand-controller/)**

Open the link, click **Start**, and allow camera access. Works best in Chrome or Edge on a computer with a webcam. The video is processed on your device and is never sent to a server.

> The web version is a demo: it controls elements **inside the page** only (a cursor, a volume bar, slides, a scroll box, a drawing board, a play/pause button).

## 💻 Desktop version (controls your real computer)

The Python version moves your real mouse, changes your system volume, flips presentation slides, scrolls pages and presses play/pause on your media player.

### Setup

1. Install [Python 3.9+](https://www.python.org/downloads/) (tick **Add Python to PATH** on Windows).
2. Download this repository (**Code → Download ZIP**) and extract it.
3. Open a terminal **inside the extracted folder** and run:

```
pip install -r requirements.txt
```

### Run

```
python main.py --dry-run
```

`--dry-run` only prints what it *would* do, without touching your computer. Use it first to check that your gestures are recognized. The model is downloaded automatically on the first run (internet required).

When you are happy with it, run it for real:

```
python main.py
```

Add `--camera 1` if the wrong camera opens.

## Modes and gestures

Switch modes with the keys **1**–**6** while the camera window is focused (**c** clears the drawing, **q** quits).

| Key | Mode | Gesture | What it does (desktop version) |
|---|---|---|---|
| 1 | Mouse | Raise your index finger to move. Spread index + middle apart, then bring them together to click. | Moves the real cursor and clicks |
| 2 | Volume | Open / close thumb and index finger | Raises / lowers the system volume |
| 3 | Slides | Open hand, swipe right = next, left = previous | Sends the Right / Left arrow keys |
| 4 | Scroll | Index + middle fingers only, move your hand up / down | Scrolls the active window |
| 5 | Draw | Index finger draws, two fingers lift the pen, hold a fist to clear | Draws on the camera window |
| 6 | Media | Close your hand, then open it and hold for half a second | Sends the Play / Pause media key |

## Safety and notes

- **Stop quickly:** press **q** in the camera window, or move the real mouse to a screen corner (PyAutoGUI fail-safe).
- Volume uses the keyboard volume keys, so it works on Windows and Linux; it is not reliable on macOS.
- For slides, click your presentation window first so the arrow keys go to it.
- Keep your whole hand visible, in good lighting, with a plain background if possible.
- Sensitivity can be tuned at the top of the `HandController` class in `controller.py` (for example `CLICK_RATIO`, `VOL_RANGE`, `SCROLL_GAIN`).

## Project structure

```
main.py              desktop app (camera loop, drawing, key handling)
controller.py        gesture logic for the 6 modes
actions.py           mouse / keyboard actions (supports --dry-run)
finger_counter.py    finger detection
requirements.txt     Python dependencies
docs/                the web version (served by GitHub Pages)
  index.html           page layout
  app.js               camera + MediaPipe + page wiring
  gestures.js          gesture logic (JavaScript port)
```

## How it works

MediaPipe's Hand Landmarker finds 21 landmarks on your hand in every frame. A finger counts as "up" when its tip is farther from the wrist than its middle joint, which works at any hand rotation. Gestures such as clicking, swiping or changing volume are computed from the distances and movement of these landmarks, scaled by hand size so they work at any distance from the camera.

## Credits

Built with [MediaPipe](https://ai.google.dev/edge/mediapipe), OpenCV, NumPy and PyAutoGUI.
