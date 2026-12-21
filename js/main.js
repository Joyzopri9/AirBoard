import { startCamera, stopCamera } from "./camera.js";
import { CONFIG, HAND_COLORS, LANDMARK } from "./config.js";
import { classifyGesture, GestureDebouncer, MODE } from "./gestures.js";
import { HandIdentityTracker } from "./handIdentity.js";
import { createHandTracker } from "./handTracker.js";
import { drawHands, getVideoCoverRect } from "./landmarkView.js";
import { PointSmoother } from "./smoothing.js";
import { StrokeStore } from "./strokeStore.js";
import { renderStrokes } from "./strokeView.js";

const videoEl = document.getElementById("webcam");
const drawCanvas = document.getElementById("draw-canvas");
const drawCtx = drawCanvas.getContext("2d");
const landmarkCanvas = document.getElementById("landmark-canvas");
const landmarkCtx = landmarkCanvas.getContext("2d");

const handPills = HAND_COLORS.map((meta) => {
  const el = document.getElementById(`hand-${meta.id}-pill`);
  return {
    meta,
    el,
    labelEl: el.querySelector(".pill-label"),
  };
});
const fpsPill = document.getElementById("fps-pill");
const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const delegateBadge = document.getElementById("delegate-badge");

const statusCard = document.getElementById("status-card");
const cardTitle = document.getElementById("card-title");
const cardMessage = document.getElementById("card-message");
const cardHint = document.getElementById("card-hint");
const retryBtn = document.getElementById("retry-btn");

const identityTracker = new HandIdentityTracker();
const strokeStore = new StrokeStore();

const handStates = HAND_COLORS.map((meta) => ({
  id: meta.id,
  color: meta.color,
  debouncer: new GestureDebouncer(),
  smoother: new PointSmoother(),
  present: false,
  mode: MODE.IDLE,
}));

let tracker = null;
let rafId = null;
let strokesDirty = true;
let frameCount = 0;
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

function updateFps(nowMs) {
  frameCount += 1;
  const elapsed = nowMs - fpsWindowStart;
  if (elapsed >= 500) {
    const fps = Math.round((frameCount * 1000) / elapsed);
    fpsPill.textContent = `${fps} fps`;
    frameCount = 0;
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

function getMinDistNorm() {
  const rect = getVideoCoverRect(
    videoEl.videoWidth,
    videoEl.videoHeight,
    drawCanvas.clientWidth,
    drawCanvas.clientHeight
  );
  return CONFIG.stroke.minPointDistancePx / Math.max(rect.drawW, rect.drawH, 1);
}

function resetAllHands() {
  identityTracker.reset();
  for (const state of handStates) {
    state.debouncer.reset();
    state.smoother.reset();
    state.present = false;
    state.mode = MODE.IDLE;
    if (strokeStore.endStroke(state.id)) {
      strokesDirty = true;
    }
  }
}

function clearCanvas() {
  strokeStore.clear();
  for (const state of handStates) {
    state.debouncer.reset();
    state.mode = MODE.IDLE;
  }
  strokesDirty = true;
  renderStrokes(drawCtx, strokeStore.getRenderableStrokes(), videoEl, drawCanvas);
  updateHandHud();
}

function processHands(rawDetections, nowMs) {
  const trackedHands = identityTracker.assign(rawDetections, nowMs);
  const seenIds = new Set();
  const minDistNorm = getMinDistNorm();
  const renderHands = [];

  for (const hand of trackedHands) {
    seenIds.add(hand.handId);
    const state = handStates[hand.handId];
    state.present = true;

    const rawTip = hand.landmarks[LANDMARK.INDEX_TIP];
    const cursorPoint = state.smoother.update({ x: 1 - rawTip.x, y: rawTip.y });
    const rawMode = classifyGesture(hand.landmarks);
    const mode = state.debouncer.update(rawMode);
    const prevMode = state.mode;
    state.mode = mode;

    if (mode === MODE.DRAW) {
      if (prevMode !== MODE.DRAW || !strokeStore.hasActiveStroke(hand.handId)) {
        strokeStore.startStroke(hand.handId, cursorPoint, {
          color: state.color,
          size: CONFIG.stroke.defaultSize,
        });
        strokesDirty = true;
      } else if (strokeStore.appendPoint(hand.handId, cursorPoint, minDistNorm)) {
        strokesDirty = true;
      }
    } else if (strokeStore.hasActiveStroke(hand.handId)) {
      strokeStore.endStroke(hand.handId);
      strokesDirty = true;
    }

    renderHands.push({
      landmarks: hand.landmarks,
      color: hand.color,
      mode,
      cursorPoint,
    });
  }

  // Handle hands that disappeared without touching the other hand's state
  for (const state of handStates) {
    if (!seenIds.has(state.id)) {
      if (strokeStore.hasActiveStroke(state.id)) {
        strokeStore.endStroke(state.id);
        strokesDirty = true;
      }
      state.present = false;
      state.mode = MODE.IDLE;
      state.debouncer.reset();
      state.smoother.reset();
    }
  }

  return renderHands;
}

function loop(nowMs) {
  const rawDetections = tracker?.detect(videoEl, nowMs) ?? [];
  const renderHands = processHands(rawDetections, nowMs);

  if (strokesDirty) {
    renderStrokes(drawCtx, strokeStore.getRenderableStrokes(), videoEl, drawCanvas);
    strokesDirty = false;
  }

  drawHands(landmarkCtx, renderHands, videoEl, landmarkCanvas);
  updateHandHud();
  updateFps(nowMs);
  rafId = requestAnimationFrame(loop);
}

function cleanup() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  resetAllHands();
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

  strokesDirty = true;
  frameCount = 0;
  fpsWindowStart = performance.now();
  rafId = requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  const tag = event.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || event.repeat) return;
  if (event.key === "c" || event.key === "C") {
    clearCanvas();
  }
});

window.addEventListener("resize", () => {
  strokesDirty = true;
});

retryBtn.addEventListener("click", () => {
  init();
});

window.addEventListener("beforeunload", cleanup);

init();
