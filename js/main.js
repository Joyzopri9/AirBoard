import { startCamera, stopCamera } from "./camera.js";
import { CONFIG, HAND_COLORS, LANDMARK } from "./config.js";
import { classifyGesture, MODE } from "./gestures.js";
import { HandIdentityTracker } from "./handIdentity.js";
import { createHandTracker } from "./handTracker.js";
import { drawHands, getVideoCoverRect } from "./landmarkView.js";
import { OneEuroFilter2D } from "./smoothing.js";
import { StrokeSession } from "./strokeSession.js";
import { StrokeStore } from "./strokeStore.js";
import { renderStrokes } from "./strokeView.js";

const videoEl = document.getElementById("webcam");
const staticCanvas = document.getElementById("static-canvas");
const staticCtx = staticCanvas.getContext("2d");
const activeCanvas = document.getElementById("active-canvas");
const activeCtx = activeCanvas.getContext("2d");
const landmarkCanvas = document.getElementById("landmark-canvas");
const landmarkCtx = landmarkCanvas.getContext("2d");

const handPills = HAND_COLORS.map((meta) => {
  const el = document.getElementById(`hand-${meta.id}-pill`);
  return { meta, el, labelEl: el.querySelector(".pill-label") };
});
const fpsPill = document.getElementById("fps-pill");
const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const delegateBadge = document.getElementById("delegate-badge");

const debugPanel = document.getElementById("debug-panel");
const debugBody = document.getElementById("debug-body");

const statusCard = document.getElementById("status-card");
const cardTitle = document.getElementById("card-title");
const cardMessage = document.getElementById("card-message");
const cardHint = document.getElementById("card-hint");
const retryBtn = document.getElementById("retry-btn");

const identityTracker = new HandIdentityTracker();
const strokeStore = new StrokeStore();

const handStates = HAND_COLORS.map((meta) => ({
  id: meta.id,
  short: meta.short,
  color: meta.color,
  filter: new OneEuroFilter2D(),
  session: new StrokeSession(meta.id, meta.color, strokeStore),
  present: false,
  handedness: null,
  rawMode: MODE.IDLE,
  mode: MODE.IDLE,
  metrics: null,
  cursorPoint: null,
  landmarks: null,
}));

let tracker = null;
let rafId = null;
let staticDirty = true;
let activeDirty = true;
let showDebug = false;

let frameCount = 0;
let detCount = 0;
let fps = 0;
let detFps = 0;
let staticRedraws = 0;
let fpsWindowStart = performance.now();

function setStatus(text, state = "loading") {
  statusText.textContent = text;
  statusDot.classList.remove("ready", "error");
  if (state === "ready") statusDot.classList.add("ready");
  if (state === "error") statusDot.classList.add("error");
}

function showCard(title, message, { hint = "", isError = false, showRetry = false } = {}) {
  cardTitle.textContent = title;
  cardMessage.textContent = message;
  cardHint.textContent = hint;
  cardHint.hidden = !hint;
  retryBtn.hidden = !showRetry;
  statusCard.classList.toggle("is-error", isError);
  statusCard.hidden = false;
}

function hideCard() {
  statusCard.hidden = true;
}

function updateFps(nowMs, isNewFrame) {
  frameCount += 1;
  if (isNewFrame) detCount += 1;
  const elapsed = nowMs - fpsWindowStart;
  if (elapsed >= 500) {
    fps = Math.round((frameCount * 1000) / elapsed);
    detFps = Math.round((detCount * 1000) / elapsed);
    fpsPill.textContent = `${fps} fps`;
    frameCount = 0;
    detCount = 0;
    fpsWindowStart = nowMs;
  }
}

function updateHandHud() {
  for (const pill of handPills) {
    const state = handStates[pill.meta.id];
    const modeText = state.mode === MODE.DRAW ? "DRAWING" : "IDLE";
    pill.labelEl.textContent = state.present
      ? `${pill.meta.short}: ${modeText}`
      : `${pill.meta.short}: --`;
    pill.el.classList.toggle("is-tracked", state.present);
    pill.el.classList.toggle("is-drawing", state.present && state.mode === MODE.DRAW);
  }
}

function updateDebugHud() {
  if (!showDebug) return;
  const lines = [
    `FPS: ${fps} | Det: ${detFps}/s | Delegate: ${tracker?.delegate ?? "--"}`,
    `Strokes cached: ${strokeStore.getCommittedStrokes().length} (redraws: ${staticRedraws})`,
    "",
  ];

  for (const s of handStates) {
    const idx = s.metrics?.index;
    const angleText = idx ? `${Math.round(idx.pipAngle)}°/${idx.extRatio.toFixed(2)}` : "--";
    lines.push(
      `${s.short} ${s.present ? "ON " : "OFF"} | raw:${s.rawMode} mode:${s.mode} | ${s.handedness ?? "--"}`,
      `   idx: ${angleText} | bridged: ${s.session.bridgedCount}`,
      `   last end: ${s.session.lastEndReason}`
    );
  }

  debugBody.textContent = lines.join("\n");
}

function getMinDistNorm() {
  const rect = getVideoCoverRect(
    videoEl.videoWidth,
    videoEl.videoHeight,
    activeCanvas.clientWidth,
    activeCanvas.clientHeight
  );
  return CONFIG.stroke.minPointDistancePx / Math.max(rect.drawW, rect.drawH, 1);
}

function clearCanvas() {
  strokeStore.clear();
  for (const state of handStates) {
    state.filter.reset();
    state.session.reset("cleared");
    state.mode = MODE.IDLE;
    state.rawMode = MODE.IDLE;
  }
  staticDirty = true;
  activeDirty = true;
  redrawCanvases();
  updateHandHud();
  updateDebugHud();
}

function processNewFrame(rawDetections, nowMs) {
  const trackedHands = identityTracker.assign(rawDetections, nowMs);
  const seenIds = new Set();
  const minDistNorm = getMinDistNorm();

  for (const hand of trackedHands) {
    seenIds.add(hand.handId);
    const state = handStates[hand.handId];
    state.present = true;
    state.handedness = hand.handedness;
    state.landmarks = hand.landmarks;

    const rawTip = hand.landmarks[LANDMARK.INDEX_TIP];
    const cursorPoint = state.filter.update({ x: 1 - rawTip.x, y: rawTip.y }, nowMs);
    state.cursorPoint = cursorPoint;

    const { mode: rawMode, metrics } = classifyGesture(hand.landmarks, state.mode);
    state.rawMode = rawMode;
    state.metrics = metrics;

    const res = state.session.update({
      rawMode,
      point: cursorPoint,
      nowMs,
      minDistNorm,
      strokeSize: CONFIG.stroke.defaultSize,
    });
    state.mode = res.mode;
    if (res.staticDirty) staticDirty = true;
    if (res.activeDirty) activeDirty = true;
  }

  for (const state of handStates) {
    if (!seenIds.has(state.id)) {
      const res = state.session.onHandLost(nowMs);
      if (res.staticDirty) staticDirty = true;
      if (res.activeDirty) activeDirty = true;
      state.present = false;
      state.handedness = null;
      state.landmarks = null;
      state.cursorPoint = null;
      state.metrics = null;
      state.rawMode = MODE.IDLE;
      state.mode = MODE.IDLE;
      state.filter.reset();
    }
  }
}

function redrawCanvases() {
  if (staticDirty) {
    renderStrokes(staticCtx, strokeStore.getCommittedStrokes(), videoEl, staticCanvas);
    staticDirty = false;
    staticRedraws += 1;
  }
  if (activeDirty) {
    renderStrokes(activeCtx, strokeStore.getActiveStrokes(), videoEl, activeCanvas);
    activeDirty = false;
  }
}

function buildRenderHands() {
  return handStates
    .filter((s) => s.present && s.landmarks)
    .map((s) => ({
      landmarks: s.landmarks,
      color: s.color,
      mode: s.mode,
      cursorPoint: s.cursorPoint,
      labelShort: s.short,
    }));
}

function loop(nowMs) {
  const { detections, isNewFrame } = tracker
    ? tracker.detect(videoEl, nowMs)
    : { detections: [], isNewFrame: false };

  if (isNewFrame) {
    processNewFrame(detections, nowMs);
  }

  redrawCanvases();

  if (isNewFrame || showDebug) {
    drawHands(landmarkCtx, buildRenderHands(), videoEl, landmarkCanvas, { showDebug });
    updateHandHud();
  }

  updateFps(nowMs, isNewFrame);
  updateDebugHud();
  rafId = requestAnimationFrame(loop);
}

function cleanup() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  identityTracker.reset();
  for (const state of handStates) {
    state.filter.reset();
    state.session.onHandLost(performance.now());
    state.present = false;
    state.landmarks = null;
    state.mode = MODE.IDLE;
  }
  tracker?.close();
  tracker = null;
  stopCamera(videoEl);
}

async function init() {
  cleanup();
  delegateBadge.hidden = true;
  fpsPill.textContent = "-- fps";
  updateHandHud();

  showCard(
    "Starting AirBoard",
    "Requesting webcam access and loading the MediaPipe hand-tracking model…"
  );
  setStatus("Requesting camera access…", "loading");

  try {
    await startCamera(videoEl);
  } catch (err) {
    setStatus("Camera error", "error");
    showCard("Camera unavailable", err.message, {
      hint: err.hint,
      isError: true,
      showRetry: true,
    });
    return;
  }

  try {
    tracker = await createHandTracker((msg) => {
      setStatus(msg, "loading");
      cardMessage.textContent = msg;
    });
  } catch (err) {
    stopCamera(videoEl);
    setStatus("Model error", "error");
    showCard("Hand tracking failed to load", err.message, {
      hint: err.hint,
      isError: true,
      showRetry: true,
    });
    return;
  }

  delegateBadge.textContent = `${tracker.delegate} delegate`;
  delegateBadge.hidden = false;
  setStatus("Ready — raise one or two hands (index finger up to draw)", "ready");
  hideCard();

  staticDirty = true;
  activeDirty = true;
  staticRedraws = 0;
  frameCount = 0;
  detCount = 0;
  fpsWindowStart = performance.now();
  rafId = requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  const tag = event.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || event.repeat) return;
  if (event.key === "c" || event.key === "C") {
    clearCanvas();
  } else if (event.key === "d" || event.key === "D") {
    showDebug = !showDebug;
    debugPanel.hidden = !showDebug;
    updateDebugHud();
  }
});

window.addEventListener("resize", () => {
  staticDirty = true;
  activeDirty = true;
});

retryBtn.addEventListener("click", () => {
  init();
});

window.addEventListener("beforeunload", cleanup);

init();
