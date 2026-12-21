import { startCamera, stopCamera } from "./camera.js";
import { CONFIG, HAND_COLORS, LANDMARK, PALETTE } from "./config.js";
import {
  classifyGesture,
  getPalmCenterMirrored,
  getPinchMidpointMirrored,
  MODE,
} from "./gestures.js";
import { HandController } from "./handController.js";
import { HandIdentityTracker } from "./handIdentity.js";
import { createHandTracker } from "./handTracker.js";
import { drawHands, getVideoCoverRect } from "./landmarkView.js";
import { initPwa } from "./pwa.js";
import { OneEuroFilter2D } from "./smoothing.js";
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
const startScreen = document.getElementById("start-screen");
const startCameraBtn = document.getElementById("start-camera-btn");
const installStartBtn = document.getElementById("install-btn-start");
const installPanelBtn = document.getElementById("install-btn-panel");
const cardTitle = document.getElementById("card-title");
const cardMessage = document.getElementById("card-message");
const cardHint = document.getElementById("card-hint");
const retryBtn = document.getElementById("retry-btn");

const swatchGrid = document.getElementById("swatch-grid");
const targetBtns = [...document.querySelectorAll(".target-btn")];
const brushSizeInput = document.getElementById("brush-size");
const sizeValue = document.getElementById("size-value");
const sizeDot = document.getElementById("size-dot");
const undoBtn = document.getElementById("undo-btn");
const clearBtn = document.getElementById("clear-btn");

const identityTracker = new HandIdentityTracker();
const strokeStore = new StrokeStore();

const handStates = HAND_COLORS.map((meta) => ({
  id: meta.id,
  short: meta.short,
  color: meta.color,
  filter: new OneEuroFilter2D(),
  grabFilter: new OneEuroFilter2D(),
  palmFilter: new OneEuroFilter2D({ minCutoff: 1.0, beta: 3.0, dCutoff: 1.0 }),
  controller: new HandController(meta.id, meta.color, strokeStore),
  present: false,
  handedness: null,
  rawMode: MODE.IDLE,
  mode: MODE.IDLE,
  metrics: null,
  cursorPoint: null,
  grabPoint: null,
  landmarks: null,
}));

let colorTarget = "0"; // "0", "1", or "both"
let brushSize = CONFIG.stroke.defaultSize;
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

const MODE_LABELS = {
  [MODE.IDLE]: "IDLE",
  [MODE.DRAW]: "DRAWING",
  [MODE.GRAB]: "GRABBING",
  [MODE.PALM]: "HOLD...",
  [MODE.ERASE]: "ERASING",
};

const MODE_ACCENTS = {
  [MODE.GRAB]: "#ffe047",
  [MODE.PALM]: "#ffbe3b",
  [MODE.ERASE]: "#ff4d6d",
};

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

function syncPaletteUi() {
  const buttons = swatchGrid.querySelectorAll(".swatch");
  for (const btn of buttons) {
    const hex = btn.dataset.color;
    const h0 = handStates[0].color.toLowerCase() === hex.toLowerCase();
    const h1 = handStates[1].color.toLowerCase() === hex.toLowerCase();
    const isTargetSelected =
      (colorTarget === "0" && h0) ||
      (colorTarget === "1" && h1) ||
      (colorTarget === "both" && h0 && h1);
    btn.classList.toggle("is-selected", isTargetSelected);

    const badgeWrap = btn.querySelector(".swatch-badges");
    badgeWrap.innerHTML = "";
    if (h0) {
      const b = document.createElement("span");
      b.className = "swatch-badge";
      b.textContent = "1";
      badgeWrap.appendChild(b);
    }
    if (h1) {
      const b = document.createElement("span");
      b.className = "swatch-badge";
      b.textContent = "2";
      badgeWrap.appendChild(b);
    }
  }

  const previewColor =
    colorTarget === "1" ? handStates[1].color : handStates[0].color;
  sizeDot.style.width = `${brushSize}px`;
  sizeDot.style.height = `${brushSize}px`;
  sizeDot.style.background = previewColor;
  sizeDot.style.boxShadow = `0 0 10px ${previewColor}`;
  sizeValue.textContent = `${brushSize} px`;
}

function buildPalette() {
  swatchGrid.innerHTML = "";
  for (const swatch of PALETTE) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.dataset.color = swatch.hex;
    btn.title = swatch.name;
    btn.setAttribute("aria-label", swatch.name);
    btn.style.setProperty("--swatch-color", swatch.hex);

    const badges = document.createElement("span");
    badges.className = "swatch-badges";
    btn.appendChild(badges);

    btn.addEventListener("click", () => {
      if (colorTarget === "0" || colorTarget === "both") {
        handStates[0].color = swatch.hex;
        handStates[0].controller.setColor(swatch.hex);
      }
      if (colorTarget === "1" || colorTarget === "both") {
        handStates[1].color = swatch.hex;
        handStates[1].controller.setColor(swatch.hex);
      }
      syncPaletteUi();
      updateHandHud();
    });

    swatchGrid.appendChild(btn);
  }
  syncPaletteUi();
}

function updateUndoButton() {
  undoBtn.disabled = !strokeStore.canUndo();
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
    const modeText = MODE_LABELS[state.mode] ?? "IDLE";
    pill.labelEl.textContent = state.present
      ? `${pill.meta.short}: ${modeText}`
      : `${pill.meta.short}: --`;
    pill.el.style.setProperty("--hand-color", state.color);
    pill.el.style.setProperty(
      "--hand-accent",
      MODE_ACCENTS[state.mode] ?? state.color
    );
    pill.el.classList.toggle("is-tracked", state.present);
    pill.el.classList.toggle("is-active", state.present && state.mode !== MODE.IDLE);
  }
}

function updateDebugHud() {
  if (!showDebug) return;
  const lines = [
    `FPS: ${fps} | Det: ${detFps}/s | Delegate: ${tracker?.delegate ?? "--"}`,
    `Strokes cached: ${strokeStore.getCommittedStrokes().length} (redraws: ${staticRedraws})`,
    `Undo stack: ${strokeStore.history.length}`,
    "",
  ];

  for (const s of handStates) {
    const idx = s.metrics?.index;
    const pinch = s.metrics?.pinchRatio;
    const angleText = idx ? `${Math.round(idx.pipAngle)}°/${idx.extRatio.toFixed(2)}` : "--";
    const pinchText = pinch !== undefined ? pinch.toFixed(2) : "--";
    lines.push(
      `${s.short} ${s.present ? "ON " : "OFF"} | raw:${s.rawMode} mode:${s.mode} | ${s.handedness ?? "--"}`,
      `   idx:${angleText} pinch:${pinchText} bridged:${s.controller.session.bridgedCount}`,
      `   last end: ${s.controller.session.lastEndReason}`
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

function undoLast() {
  if (strokeStore.undo()) {
    staticDirty = true;
    activeDirty = true;
    redrawCanvases();
    updateUndoButton();
    updateDebugHud();
  }
}

function clearCanvas() {
  strokeStore.clear();
  for (const state of handStates) {
    state.filter.reset();
    state.grabFilter.reset();
    state.palmFilter.reset();
    state.controller.reset("cleared");
    state.mode = MODE.IDLE;
    state.rawMode = MODE.IDLE;
  }
  staticDirty = true;
  activeDirty = true;
  redrawCanvases();
  updateHandHud();
  updateUndoButton();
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
    const drawPoint = state.filter.update({ x: 1 - rawTip.x, y: rawTip.y }, nowMs);
    const grabPoint = state.grabFilter.update(getPinchMidpointMirrored(hand.landmarks), nowMs);
    const palmPoint = state.palmFilter.update(getPalmCenterMirrored(hand.landmarks), nowMs);

    state.cursorPoint = drawPoint;
    state.grabPoint = grabPoint;

    const { mode: rawMode, metrics } = classifyGesture(hand.landmarks, state.mode);
    state.rawMode = rawMode;
    state.metrics = metrics;

    const res = state.controller.update({
      rawMode,
      drawPoint,
      grabPoint,
      palmPoint,
      nowMs,
      minDistNorm,
      strokeSize: brushSize,
    });
    state.mode = res.mode;
    if (res.staticDirty) staticDirty = true;
    if (res.activeDirty) activeDirty = true;
    if (res.historyDirty) updateUndoButton();
  }

  for (const state of handStates) {
    if (!seenIds.has(state.id)) {
      const res = state.controller.onHandLost(nowMs);
      if (res.staticDirty) staticDirty = true;
      if (res.activeDirty) activeDirty = true;
      if (res.historyDirty) updateUndoButton();
      state.present = false;
      state.handedness = null;
      state.landmarks = null;
      state.cursorPoint = null;
      state.grabPoint = null;
      state.metrics = null;
      state.rawMode = MODE.IDLE;
      state.mode = MODE.IDLE;
      state.filter.reset();
      state.grabFilter.reset();
      state.palmFilter.reset();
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
    renderStrokes(activeCtx, strokeStore.getDynamicStrokes(), videoEl, activeCanvas, {
      grabbedIds: strokeStore.getGrabbedIds(),
    });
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
      grabPoint: s.grabPoint,
      eraserCenter: s.controller.eraserCenter,
      eraseProgress: s.controller.eraseProgress,
      eraseRadiusNorm: s.controller.eraseRadiusNorm,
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
    state.grabFilter.reset();
    state.palmFilter.reset();
    state.controller.onHandLost(performance.now());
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
  updateUndoButton();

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
  setStatus("Ready — index to draw, pinch to grab, hold open palm to erase", "ready");
  hideCard();

  staticDirty = true;
  activeDirty = true;
  staticRedraws = 0;
  frameCount = 0;
  detCount = 0;
  fpsWindowStart = performance.now();
  rafId = requestAnimationFrame(loop);
}

// Side panel controls (mouse / keyboard)
for (const btn of targetBtns) {
  btn.addEventListener("click", () => {
    colorTarget = btn.dataset.target;
    for (const b of targetBtns) {
      b.classList.toggle("is-active", b === btn);
    }
    syncPaletteUi();
  });
}

brushSizeInput.addEventListener("input", () => {
  brushSize = Number(brushSizeInput.value);
  syncPaletteUi();
});

undoBtn.addEventListener("click", undoLast);
clearBtn.addEventListener("click", clearCanvas);

window.addEventListener("keydown", (event) => {
  const tag = event.target?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA") return;

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    undoLast();
    return;
  }
  if (event.repeat) return;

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

startCameraBtn.addEventListener("click", () => {
  startScreen.hidden = true;
  init();
});

buildPalette();
initPwa({ installButtons: [installStartBtn, installPanelBtn] });
