import { startCamera, stopCamera } from "./camera.js";
import { createHandTracker } from "./handTracker.js";
import { drawLandmarks } from "./landmarkView.js";

const videoEl = document.getElementById("webcam");
const canvasEl = document.getElementById("landmark-canvas");
const ctx = canvasEl.getContext("2d");

const handPill = document.getElementById("hand-pill");
const fpsPill = document.getElementById("fps-pill");
const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const delegateBadge = document.getElementById("delegate-badge");

const statusCard = document.getElementById("status-card");
const cardTitle = document.getElementById("card-title");
const cardMessage = document.getElementById("card-message");
const cardHint = document.getElementById("card-hint");
const retryBtn = document.getElementById("retry-btn");

let tracker = null;
let rafId = null;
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

function updateHandStatus(hasHand) {
  handPill.textContent = hasHand ? "Hand tracked" : "No hand";
  handPill.classList.toggle("pill-active", hasHand);
  handPill.classList.toggle("pill-muted", !hasHand);
}

function loop(nowMs) {
  const landmarks = tracker?.detect(videoEl, nowMs) ?? null;
  drawLandmarks(ctx, landmarks, videoEl, canvasEl);
  updateHandStatus(Boolean(landmarks));
  updateFps(nowMs);
  rafId = requestAnimationFrame(loop);
}

function cleanup() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  tracker?.close();
  tracker = null;
  stopCamera(videoEl);
}

async function init() {
  cleanup();
  delegateBadge.hidden = true;
  fpsPill.textContent = "-- fps";
  updateHandStatus(false);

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
  setStatus("Ready — show one hand to the camera", "ready");
  hideCard();

  frameCount = 0;
  fpsWindowStart = performance.now();
  rafId = requestAnimationFrame(loop);
}

retryBtn.addEventListener("click", () => {
  init();
});

window.addEventListener("beforeunload", cleanup);

init();
