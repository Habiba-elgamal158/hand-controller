"""Gesture -> action logic. Pure Python (no camera/model), so it is easy to test.

Modes:
  mouse  : index finger moves the cursor, index+middle tips together = click
  volume : thumb-index distance sets volume (open = louder, pinch = quieter)
  slides : open hand swipe right = next slide, swipe left = previous
  scroll : index+middle fingers up, move hand up/down = scroll the page
  draw   : index finger draws in the air, hold a fist = clear
  media  : hold an open hand for half a second = play / pause
"""
from collections import deque
from math import hypot

import numpy as np

from finger_counter import fingers_up

MODES = ("mouse", "volume", "slides", "scroll", "draw", "media")


def dist(a, b):
    return hypot(a.x - b.x, a.y - b.y)


def hand_size(lm):
    return max(dist(lm[0], lm[9]), 1e-6)  


def pinch_ratio(lm, a, b):
    return dist(lm[a], lm[b]) / hand_size(lm)


class Cooldown:
    def __init__(self, seconds):
        self.seconds, self.last = seconds, -1e9

    def ready(self, now):
        if now - self.last >= self.seconds:
            self.last = now
            return True
        return False


class SwipeDetector:
    def __init__(self, window=0.4, min_dx=0.25):
        self.window, self.min_dx, self.hist = window, min_dx, deque()

    def clear(self):
        self.hist.clear()

    def update(self, t, x):
        self.hist.append((t, x))
        while self.hist and t - self.hist[0][0] > self.window:
            self.hist.popleft()
        if len(self.hist) >= 3:
            dx = self.hist[-1][1] - self.hist[0][1]
            if abs(dx) >= self.min_dx:
                self.hist.clear()
                return "right" if dx > 0 else "left"
        return None


class HandController:
    MARGIN = 0.2          
    CLICK_RATIO = 0.15    
    CLICK_OPEN = 0.40     
    VOL_DEADZONE = 6      
    VOL_RANGE = (0.2, 1.2)
    SCROLL_GAIN = 80     
    SCROLL_DEADZONE = 0.004
    CLEAR_HOLD = 0.6      
    MEDIA_HOLD = 0.5      

    def __init__(self, actions):
        self.actions = actions
        self.screen_w, self.screen_h = actions.screen_size()
        self.click_cd = Cooldown(0.6)
        self.swipe_cd = Cooldown(1.0)
        self.swipe = SwipeDetector()
        self.media_cd = Cooldown(1.5)
        self.strokes = []  
        self.reset()

    def reset(self):
        self.cursor = None
        self.click_armed = False
        self.vol_level = None   
        self.vol_anchor = None  
        self.swipe.clear()
        self.scroll_prev = None
        self.scroll_acc = 0.0
        self.current = None      
        self.fist_since = None
        self.open_since = None
        self.media_armed = False

    def clear_drawing(self):
        self.strokes = []
        self.current = None

    def process(self, mode, hand, now):
        up = fingers_up(hand)
        return getattr(self, f"_{mode}")(hand, up, now)

    # ---- mode 1: mouse ----
    def _mouse(self, hand, up, now):
        if not up["Index"]:
            self.cursor = None
            self.click_armed = False
            return "Raise index finger to move"
        tip = hand[8]
        nx = np.clip((tip.x - self.MARGIN) / (1 - 2 * self.MARGIN), 0, 1)
        ny = np.clip((tip.y - self.MARGIN) / (1 - 2 * self.MARGIN), 0, 1)
        target = np.array([nx * self.screen_w, ny * self.screen_h])
        self.cursor = target if self.cursor is None else self.cursor + (target - self.cursor) * 0.3
        self.actions.move(*self.cursor)
        if up["Middle"]:
            ratio = pinch_ratio(hand, 8, 12)
            if ratio > self.CLICK_OPEN:
                self.click_armed = True         
            elif ratio < self.CLICK_RATIO and self.click_armed and self.click_cd.ready(now):
                self.click_armed = False         
                self.actions.click()
                return "CLICK"
        else:
            self.click_armed = False
        return "Moving"

    # ---- mode 2: volume ----
    def _volume(self, hand, up, now):
        lo, hi = self.VOL_RANGE
        target = float(np.interp(pinch_ratio(hand, 4, 8), [lo, hi], [0, 100]))
        self.vol_level = target if self.vol_level is None else self.vol_level + (target - self.vol_level) * 0.25
        if self.vol_anchor is None:
            self.vol_anchor = self.vol_level  
        delta = self.vol_level - self.vol_anchor
        steps = int(delta / 2) if abs(delta) >= self.VOL_DEADZONE else 0
        if steps:
            self.actions.volume(steps)
            self.vol_anchor += steps * 2
        return f"Volume gesture: {self.vol_level:.0f}%"

    # ---- mode 3: slides ----
    def _slides(self, hand, up, now):
        if sum(up.values()) < 4:  
            self.swipe.clear()
            return "Open your hand, then swipe"
        direction = self.swipe.update(now, hand[0].x)
        if direction and self.swipe_cd.ready(now):
            self.actions.key("right" if direction == "right" else "left")
            return "NEXT >>" if direction == "right" else "<< PREVIOUS"
        return "Swipe left / right"

    # ---- mode 4: scroll ----
    def _scroll(self, hand, up, now):
        if not (up["Index"] and up["Middle"]) or up["Ring"] or up["Pinky"]:
            self.scroll_prev = None
            return "Raise index + middle to scroll"
        y = (hand[8].y + hand[12].y) / 2
        if self.scroll_prev is not None:
            dy = y - self.scroll_prev
            if abs(dy) > self.SCROLL_DEADZONE:
                self.scroll_acc += -dy * self.SCROLL_GAIN  
            n = int(self.scroll_acc)
            if n:
                self.actions.scroll(n)
                self.scroll_acc -= n
        self.scroll_prev = y
        return "Scrolling"

    # ---- mode 5: draw in the air ----
    def _draw(self, hand, up, now):
        n = sum(up.values())
        if n == 0:  # fist held = clear
            self.current = None
            if self.fist_since is None:
                self.fist_since = now
            elif now - self.fist_since >= self.CLEAR_HOLD and self.strokes:
                self.clear_drawing()
                self.fist_since = None
                return "CLEARED"
            return "Hold fist to clear"
        self.fist_since = None
        if up["Index"] and not up["Middle"]:  
            tip = hand[8]
            if self.current is None:
                self.current = []
                self.strokes.append(self.current)
                pt = (tip.x, tip.y)
            else:
                px, py = self.current[-1]
                pt = (px + (tip.x - px) * 0.5, py + (tip.y - py) * 0.5)  
            self.current.append(pt)
            return "Drawing"
        self.current = None  
        return "Pen up (raise only index to draw)"

    # ---- mode 6: media play / pause ----
    def _media(self, hand, up, now):
        if sum(up.values()) >= 4:
            if self.open_since is None:
                self.open_since = now
            if self.media_armed and now - self.open_since >= self.MEDIA_HOLD and self.media_cd.ready(now):
                self.media_armed = False  
                self.actions.key("playpause")
                return "PLAY / PAUSE"
            return "Holding..." if self.media_armed else "Close hand to re-arm"
        self.open_since = None
        self.media_armed = True
        return "Open hand and hold = play/pause"
