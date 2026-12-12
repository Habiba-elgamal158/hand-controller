
import { GestureEngine, MODES, countFingers } from "./gestures.js";

const VISION_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export function initUI() {
  const $ = (id) => document.getElementById(id);
  const ui = { mode: "mouse", audio: null, osc: null, gain: null, slide: 0, playing: false, hoverEl: null };

  const box = $("scrollBox");
  for (let i = 1; i <= 60; i++) {
    const p = document.createElement("p");
    p.textContent = `Line ${i} · move your hand up and down to read more`;
    box.appendChild(p);
  }

  const slides = [...document.querySelectorAll("#slides .slide")];
  const board = $("board");
  const bctx = board.getContext ? board.getContext("2d") : null;

  function renderBoard() {
    if (!bctx) return;
    bctx.clearRect(0, 0, board.width, board.height);
    bctx.lineWidth = 5; bctx.lineCap = "round"; bctx.lineJoin = "round"; bctx.strokeStyle = "#ff5a36";
    for (const s of ui.engine.strokes) {
      if (s.length < 2) continue;
      bctx.beginPath();
      s.forEach(([x, y], i) => (i ? bctx.lineTo(x * board.width, y * board.height) : bctx.moveTo(x * board.width, y * board.height)));
      bctx.stroke();
    }
  }
  function showSlide() {
    slides.forEach((s, i) => s.classList.toggle("active", i === ui.slide));
    $("slideNo").textContent = String(ui.slide + 1);
  }
  function setPlaying(v) {
    ui.playing = v;
    $("eq").classList.toggle("playing", v);
    $("playState").textContent = v ? "▶ Playing" : "⏸ Paused";
  }
  function setHover(el) {
    if (ui.hoverEl === el) return;
    ui.hoverEl?.classList.remove("hover");
    ui.hoverEl = el;
    el?.classList.add("hover");
  }

  ui.engine = new GestureEngine({
    move(nx, ny) {
      const x = nx * window.innerWidth, y = ny * window.innerHeight;
      const c = $("cursor");
      c.style.left = x + "px"; c.style.top = y + "px";
      const el = document.elementFromPoint?.(x, y);
      setHover(el ? el.closest("button") : null);
    },
    click() {
      const c = $("cursor");
      c.classList.add("pulse"); setTimeout(() => c.classList.remove("pulse"), 250);
      ui.hoverEl?.click();
    },
    volume(v) {
      $("volFill").style.width = v.toFixed(0) + "%";
      $("volText").textContent = Math.round(v) + "%";
      if (ui.gain) ui.gain.gain.value = (v / 100) * 0.15;
    },
    swipe(dir) {
      ui.slide = (ui.slide + (dir === "right" ? 1 : -1) + slides.length) % slides.length;
      showSlide();
    },
    scroll(n) { box.scrollTop -= n * 30; },  
    media() { setPlaying(!ui.playing); },
  });

  ui.setMode = (m) => {
    if (!MODES.includes(m)) return;
    ui.mode = m;
    ui.engine.reset();
    setHover(null);
    $("cursor").style.display = m === "mouse" ? "block" : "none";
    document.querySelectorAll("#tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === m)));
    MODES.forEach((x) => $("panel-" + x).classList.toggle("active", x === m));
  };
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => ui.setMode(b.dataset.mode)));
  document.addEventListener("keydown", (e) => {
    if (e.key >= "1" && e.key <= String(MODES.length)) ui.setMode(MODES[+e.key - 1]);
    if (e.key === "c" || e.key === "C") { ui.engine.clearDrawing(); renderBoard(); }
  });
  $("clearBtn").addEventListener("click", () => { ui.engine.clearDrawing(); renderBoard(); });

  document.querySelectorAll(".demo-btn").forEach((b) =>
    b.addEventListener("click", () => {
      b.dataset.count = String(+b.dataset.count + 1);
      b.querySelector("b").textContent = b.dataset.count;
    }));

  $("toneBtn").addEventListener("click", () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ui.audio) ui.audio = new AC();
    if (ui.osc) { ui.osc.stop(); ui.osc = null; ui.gain = null; $("toneBtn").textContent = "🔊 Play test tone"; return; }
    ui.osc = ui.audio.createOscillator(); ui.gain = ui.audio.createGain();
    ui.osc.frequency.value = 330; ui.gain.gain.value = 0.05;
    ui.osc.connect(ui.gain).connect(ui.audio.destination); ui.osc.start();
    $("toneBtn").textContent = "🔇 Stop tone";
  });

  ui.handle = (landmarks, nowSec) => {
    if (!landmarks) {
      ui.engine.reset();
      $("status").textContent = "No hand detected";
      $("fingers").textContent = "–";
      return;
    }
    $("fingers").textContent = String(countFingers(landmarks));
    $("status").textContent = ui.engine.process(ui.mode, landmarks, nowSec);
    if (ui.mode === "draw") renderBoard();
  };

  ui.setMode("mouse");
  return ui;
}

export async function startCamera(ui) {
  const $ = (id) => document.getElementById(id);
  const btn = $("startBtn"), msg = $("startMsg"), err = $("errBox");
  err.textContent = "";
  btn.disabled = true;
  try {
    msg.textContent = "Loading the model... (may take a few seconds the first time)";
    const { HandLandmarker, FilesetResolver, DrawingUtils } = await import(VISION_URL + "/vision_bundle.mjs");
    const fileset = await FilesetResolver.forVisionTasks(VISION_URL + "/wasm");
    const make = (delegate) => HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_URL, delegate },
      runningMode: "VIDEO", numHands: 1,
      minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.6,
    });
    let landmarker;
    try { landmarker = await make("GPU"); } catch { landmarker = await make("CPU"); }

    msg.textContent = "Opening the camera... click Allow if the browser asks";
    const video = $("video");
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
    await video.play();

    const overlay = $("overlay");
    overlay.width = video.videoWidth; overlay.height = video.videoHeight;
    const octx = overlay.getContext("2d");
    const drawer = new DrawingUtils(octx);
    msg.style.display = "none";
    btn.textContent = "Running ✔";

    let last = -1;
    const loop = () => {
      if (video.readyState >= 2 && video.currentTime !== last) {
        last = video.currentTime;
        const now = performance.now();
        const res = landmarker.detectForVideo(video, now);
        octx.clearRect(0, 0, overlay.width, overlay.height);
        if (res.landmarks && res.landmarks.length) {
          const lm = res.landmarks[0];
          drawer.drawConnectors(lm, HandLandmarker.HAND_CONNECTIONS, { color: "#3ecf8e", lineWidth: 3 });
          drawer.drawLandmarks(lm, { color: "#ff4d4d", radius: 3 });
          ui.handle(lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })), now / 1000);  
        } else ui.handle(null, now / 1000);
      }
      requestAnimationFrame(loop);
    };
    loop();
  } catch (e) {
    btn.disabled = false;
    msg.style.display = "flex";
    msg.textContent = "Something went wrong. See the message below.";
    err.textContent =
      e && e.name === "NotAllowedError" ? "Camera access was denied. Allow it from the lock icon next to the address bar and try again."
      : e && e.name === "NotFoundError" ? "No camera found on this device."
      : "Error: " + (e && e.message ? e.message : e);
  }
}
