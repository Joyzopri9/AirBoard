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
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  },
  stroke: {
    defaultSize: 6,
    minPointDistancePx: 2.5,
  },
  gesture: {
    enterHoldFrames: 3,
    exitHoldFrames: 4,
  },
  smoothing: {
    minAlpha: 0.25,
    maxAlpha: 0.72,
    speedScale: 0.045,
  },
  identity: {
    mismatchPenalty: 0.22,
    maxMatchCost: 0.55,
    slotTimeoutMs: 1200,
  },
};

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
  INDEX_TIP: 8,
  MIDDLE_MCP: 9,
  MIDDLE_PIP: 10,
  MIDDLE_TIP: 12,
  RING_MCP: 13,
  RING_PIP: 14,
  RING_TIP: 16,
  PINKY_MCP: 17,
  PINKY_PIP: 18,
  PINKY_TIP: 20,
};
