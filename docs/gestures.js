
export const MODES = ["mouse", "volume", "slides", "scroll", "draw", "media"];

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const handSize = (lm) => Math.max(dist(lm[0], lm[9]), 1e-6);
export const pinchRatio = (lm, a, b) => dist(lm[a], lm[b]) / handSize(lm);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function fingersUp(lm) {
  const wrist = lm[0];
  const up = {
    Thumb: dist(lm[4], lm[17]) > dist(lm[3], lm[17]),
    Index: dist(lm[8], wrist) > dist(lm[6], wrist),
    Middle: dist(lm[12], wrist) > dist(lm[10], wrist),
    Ring: dist(lm[16], wrist) > dist(lm[14], wrist),
    Pinky: dist(lm[20], wrist) > dist(lm[18], wrist),
  };
  return up;
}
export const countFingers = (lm) => Object.values(fingersUp(lm)).filter(Boolean).length;

class Cooldown {
  constructor(seconds) { this.seconds = seconds; this.last = -1e9; }
  ready(now) { if (now - this.last >= this.seconds) { this.last = now; return true; } return false; }
}

export class SwipeDetector {
  constructor(windowSec = 0.5, minDx = 0.18) { this.windowSec = windowSec; this.minDx = minDx; this.hist = []; }
  clear() { this.hist = []; }
  update(t, x) {
    this.hist.push([t, x]);
    while (this.hist.length && t - this.hist[0][0] > this.windowSec) this.hist.shift();
    if (this.hist.length >= 3) {
      const dx = this.hist[this.hist.length - 1][1] - this.hist[0][1];
      if (Math.abs(dx) >= this.minDx) { this.hist = []; return dx > 0 ? "right" : "left"; }
    }
    return null;
  }
}

export class GestureEngine {
  static MARGIN = 0.2;
  static CLICK_RATIO = 0.15;
  static CLICK_OPEN = 0.40;
  static VOL_RANGE = [0.2, 1.2];
  static SCROLL_GAIN = 25;
  static SCROLL_DEADZONE = 0.004;
  static CLEAR_HOLD = 0.6;
  static MEDIA_HOLD = 0.5;

  constructor(cb = {}) {
    this.cb = cb;
    this.clickCd = new Cooldown(0.6);
    this.swipeCd = new Cooldown(0.6);
    this.mediaCd = new Cooldown(1.5);
    this.swipe = new SwipeDetector();
    this.strokes = [];
    this.reset();
  }

  reset() {
    this.cursor = null; this.clickArmed = false;
    this.volLevel = null;
    this.swipe.clear();
    this.scrollPrev = null; this.scrollAcc = 0;
    this.current = null; this.fistSince = null;
    this.openSince = null; this.mediaArmed = false;
    this.lastSwipe = null;
  }

  clearDrawing() { this.strokes = []; this.current = null; }

  process(mode, hand, now) {
    return this["_" + mode](hand, fingersUp(hand), now);
  }

  _mouse(hand, up, now) {
    const M = GestureEngine.MARGIN;
    if (!up.Index) { this.cursor = null; this.clickArmed = false; return "Raise your index finger to move the cursor"; }
    const nx = clamp((hand[8].x - M) / (1 - 2 * M), 0, 1);
    const ny = clamp((hand[8].y - M) / (1 - 2 * M), 0, 1);
    this.cursor = this.cursor ? [lerp(this.cursor[0], nx, 0.3), lerp(this.cursor[1], ny, 0.3)] : [nx, ny];
    this.cb.move?.(this.cursor[0], this.cursor[1]);
    if (up.Middle) {
      const r = pinchRatio(hand, 8, 12);
      if (r > GestureEngine.CLICK_OPEN) this.clickArmed = true;
      else if (r < GestureEngine.CLICK_RATIO && this.clickArmed && this.clickCd.ready(now)) {
        this.clickArmed = false; this.cb.click?.(); return "CLICK";
      }
    } else this.clickArmed = false;
    return "Moving";
  }

  _volume(hand, up, now) {
    const [lo, hi] = GestureEngine.VOL_RANGE;
    const target = clamp((pinchRatio(hand, 4, 8) - lo) / (hi - lo), 0, 1) * 100;
    this.volLevel = this.volLevel === null ? target : lerp(this.volLevel, target, 0.25);
    this.cb.volume?.(this.volLevel);
    return `Volume: ${Math.round(this.volLevel)}%`;
  }

  _slides(hand, up, now) {
    if (Object.values(up).filter(Boolean).length < 3) { this.swipe.clear(); return "Open your hand, then swipe"; }
    const d = this.swipe.update(now, hand[0].x);
    if (d) {
      const last = this.lastSwipe;
     
      if (last && last.dir !== d && now - last.t < 0.8) return "Ignored the return motion";
      if (this.swipeCd.ready(now)) {
        this.lastSwipe = { dir: d, t: now };
        this.cb.swipe?.(d);
        return d === "right" ? "NEXT >>" : "<< PREVIOUS";
      }
    }
    return "Swipe left / right quickly";
  }

  _scroll(hand, up, now) {
    if (!(up.Index && up.Middle) || up.Ring || up.Pinky) { this.scrollPrev = null; return "Raise index + middle fingers only"; }
    const y = (hand[8].y + hand[12].y) / 2;
    if (this.scrollPrev !== null) {
      const dy = y - this.scrollPrev;
      if (Math.abs(dy) > GestureEngine.SCROLL_DEADZONE) this.scrollAcc += -dy * GestureEngine.SCROLL_GAIN;
      const n = Math.trunc(this.scrollAcc);
      if (n) { this.cb.scroll?.(n); this.scrollAcc -= n; }
    }
    this.scrollPrev = y;
    return "Scrolling";
  }

  _draw(hand, up, now) {
    const n = Object.values(up).filter(Boolean).length;
    if (n === 0) {
      this.current = null;
      if (this.fistSince === null) this.fistSince = now;
      else if (now - this.fistSince >= GestureEngine.CLEAR_HOLD && this.strokes.length) {
        this.clearDrawing(); this.fistSince = null; return "CLEARED";
      }
      return "Hold a fist to clear";
    }
    this.fistSince = null;
    if (up.Index && !up.Middle) {
      const tip = hand[8];
      let pt;
      if (!this.current) { this.current = []; this.strokes.push(this.current); pt = [tip.x, tip.y]; }
      else { const [px, py] = this.current[this.current.length - 1]; pt = [lerp(px, tip.x, 0.5), lerp(py, tip.y, 0.5)]; }
      this.current.push(pt);
      return "Drawing";
    }
    this.current = null;
    return "Pen up (raise only your index finger to draw)";
  }

  _media(hand, up, now) {
    if (Object.values(up).filter(Boolean).length >= 4) {
      if (this.openSince === null) this.openSince = now;
      if (this.mediaArmed && now - this.openSince >= GestureEngine.MEDIA_HOLD && this.mediaCd.ready(now)) {
        this.mediaArmed = false; this.cb.media?.(); return "PLAY / PAUSE";
      }
      return this.mediaArmed ? "Hold..." : "Close your hand first";
    }
    this.openSince = null; this.mediaArmed = true;
    return "Open hand and hold = Play/Pause";
  }
}
