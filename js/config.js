export const MEDIAPIPE_VERSION = "0.10.32";

export const CONFIG = {
  mediapipeEsmUrl: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`,
  mediapipeWasmUrl: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
  handModelUrl:
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  videoConstraints: {
    video: {
      facingMode: "user",
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  },
  handOptions: {
    numHands: 2,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.55,
    minTrackingConfidence: 0.5,
  },
  stroke: {
    defaultSize: 6,
    minSize: 2,
    maxSize: 24,
    minPointDistancePx: 2.5,
    bridgeWindowMs: 150,
    bridgeMaxDistNorm: 0.1,
    preRollMaxPoints: 6,
    maxTailPoints: 10,
  },
  gesture: {
    enterHoldFrames: 3,
    exitHoldFrames: 4,
    grabEnterFrames: 2,
    grabExitFrames: 3,
    // Index-up thresholds with hysteresis
    indexStartPipDeg: 140,
    indexStartExtRatio: 1.18,
    indexStartMcpDistScale: 0.65,
    otherStartMaxPipDeg: 148,
    otherStartMaxExtRatio: 1.16,
    indexStopPipDeg: 118,
    indexStopExtRatio: 1.06,
    indexStopMcpDistScale: 0.5,
    otherStopMaxPipDeg: 162,
    otherStopMaxExtRatio: 1.25,
    // Pinch thresholds scaled by hand size (hysteresis)
    pinchStartRatio: 0.42,
    pinchStopRatio: 0.56,
    // Open palm thresholds
    palmStartPipDeg: 145,
    palmStartExtRatio: 1.14,
    palmStopPipDeg: 130,
    palmStopExtRatio: 1.08,
  },
  tools: {
    grabHitRadiusNorm: 0.045,
    eraseHoldMs: 500,
    eraseStillToleranceNorm: 0.045,
    eraseRadiusNorm: 0.065,
  },
  smoothing: {
    minCutoff: 1.4,
    beta: 6.5,
    dCutoff: 1.0,
  },
  identity: {
    tieBreakerPenalty: 0.035,
    maxMatchCost: 0.38,
    slotTimeoutMs: 2000,
    maxPredictionSec: 0.18,
    velocitySmoothing: 0.45,
  },
};

export const PALETTE = [
  { name: "Neon Cyan", hex: "#22f3ff" },
  { name: "Neon Magenta", hex: "#ff44e3" },
  { name: "Electric Green", hex: "#38f59f" },
  { name: "Solar Yellow", hex: "#ffe047" },
  { name: "Neon Orange", hex: "#ff7b29" },
  { name: "Pulse Violet", hex: "#a26bff" },
  { name: "Coral Red", hex: "#ff4d6d" },
  { name: "Ice White", hex: "#eef6ff" },
];

export const HAND_COLORS = [
  { id: 0, label: "Hand 1", short: "H1", color: "#22f3ff", preferredLabel: "Right" },
  { id: 1, label: "Hand 2", short: "H2", color: "#ff44e3", preferredLabel: "Left" },
];

// Standard MediaPipe 21-landmark hand skeleton connections
export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],        // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],        // Index
  [5, 9], [9, 10], [10, 11], [11, 12],   // Middle
  [9, 13], [13, 14], [14, 15], [15, 16], // Ring
  [13, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [0, 17],                               // Palm base
];

export const LANDMARK = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_MCP: 5,
  INDEX_PIP: 6,
  INDEX_DIP: 7,
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_DIP: 11,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_DIP: 15,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_DIP: 19,
  PINKY_TIP: 20,
};
