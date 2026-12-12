

#Keys in the window:  1 mouse | 2 volume | 3 slides | 4 scroll | 5 draw | 6 media | c clear drawing | q quit
import argparse
import time
import urllib.request
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

from actions import Actions
from controller import MODES, HandController

MODEL_PATH = Path(__file__).parent / "models" / "hand_landmarker.task"
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/"
             "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task")
CONNECTIONS = mp.tasks.vision.HandLandmarksConnections.HAND_CONNECTIONS


def ensure_model(path=MODEL_PATH):
    if path.exists() and path.stat().st_size > 0:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    print("Downloading model...")
    try:
        urllib.request.urlretrieve(MODEL_URL, path)
    except Exception as exc:
        path.unlink(missing_ok=True)
        raise SystemExit(f"Model download failed: {exc}\nDownload manually: {MODEL_URL}\nPut it at: {path}")
    return path


def make_landmarker():
    opts = mp.tasks.vision.HandLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(ensure_model())),
        running_mode=mp.tasks.vision.RunningMode.VIDEO,
        num_hands=1,  
        min_hand_detection_confidence=0.6,
        min_hand_presence_confidence=0.6,
        min_tracking_confidence=0.6,
    )
    return mp.tasks.vision.HandLandmarker.create_from_options(opts)


def draw(frame, hand, mode, status):
    h, w = frame.shape[:2]
    pts = [(int(np.clip(l.x * w, 0, w - 1)), int(np.clip(l.y * h, 0, h - 1))) for l in hand]
    for c in CONNECTIONS:
        cv2.line(frame, pts[c.start], pts[c.end], (0, 255, 0), 2)
    for p in pts:
        cv2.circle(frame, p, 4, (255, 0, 0), -1)
    if mode == "volume":
        cv2.line(frame, pts[4], pts[8], (0, 255, 255), 3)
    if mode == "mouse":  
        cv2.rectangle(frame, (int(.2 * w), int(.2 * h)), (int(.8 * w), int(.8 * h)), (255, 255, 0), 1)


def draw_strokes(frame, strokes):
    h, w = frame.shape[:2]
    for stroke in strokes:
        pts = [(int(x * w), int(y * h)) for x, y in stroke]
        for p, q in zip(pts, pts[1:]):
            cv2.line(frame, p, q, (0, 200, 255), 5)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="print actions instead of doing them")
    ap.add_argument("--camera", type=int, default=0)
    args = ap.parse_args()

    ctrl = HandController(Actions(dry_run=args.dry_run))
    cap = cv2.VideoCapture(args.camera)
    if not cap.isOpened():
        raise SystemExit("Cannot open webcam (try --camera 1).")
    mode = MODES[0]
    last_ts = 0
    with make_landmarker() as lm:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            frame = cv2.flip(frame, 1)
            now = time.time()
            ts = max(int(now * 1000), last_ts + 1)  
            last_ts = ts
            rgb = np.ascontiguousarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            res = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ts)
            status = "No hand"
            if res.hand_landmarks:
                hand = res.hand_landmarks[0]
                status = ctrl.process(mode, hand, now)
                draw(frame, hand, mode, status)
            else:
                ctrl.reset()
            if mode == "draw":
                draw_strokes(frame, ctrl.strokes)
            cv2.putText(frame, f"Mode: {mode.upper()}", (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
            cv2.putText(frame, "1 mouse 2 volume 3 slides 4 scroll 5 draw 6 media | c clear | q quit",
                        (10, frame.shape[0] - 15), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (200, 200, 200), 1)
            cv2.putText(frame, status, (10, 65), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 255, 255), 2)
            cv2.imshow("Hand Controller", frame)
            k = cv2.waitKey(1) & 0xFF
            if k == ord("q"):
                break
            if k == ord("c"):
                ctrl.clear_drawing()
            if ord("1") <= k < ord("1") + len(MODES):
                mode = MODES[k - ord("1")]
                ctrl.reset()
    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
