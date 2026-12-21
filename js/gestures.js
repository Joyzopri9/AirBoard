import { CONFIG, LANDMARK } from "./config.js";

export const MODE = {
  IDLE: "IDLE",
  DRAW: "DRAW",
};

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Hand size scale (wrist to middle-finger MCP) used to normalize
 * distance thresholds (such as pinch in Phase 3) across camera depths.
 */
export function getHandScale(landmarks) {
  return Math.max(dist(landmarks[LANDMARK.WRIST], landmarks[LANDMARK.MIDDLE_MCP]), 0.001);
}

function isFingerExtended(landmarks, mcpIdx, pipIdx, tipIdx) {
  const wrist = landmarks[LANDMARK.WRIST];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];

  return (
    dist(tip, wrist) > dist(pip, wrist) * 1.12 &&
    dist(tip, mcp) > dist(pip, mcp) * 1.3
  );
}

function isFingerCurled(landmarks, mcpIdx, pipIdx, tipIdx) {
  const wrist = landmarks[LANDMARK.WRIST];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];

  return (
    dist(tip, wrist) < dist(pip, wrist) * 1.12 ||
    dist(tip, mcp) < dist(pip, mcp) * 1.35
  );
}

/**
 * Phase 2 gesture classifier:
 * - Only index finger up -> DRAW
 * - Anything else -> IDLE
 */
export function classifyGesture(landmarks) {
  if (!landmarks || landmarks.length < 21) {
    return MODE.IDLE;
  }

  const indexUp = isFingerExtended(
    landmarks,
    LANDMARK.INDEX_MCP,
    LANDMARK.INDEX_PIP,
    LANDMARK.INDEX_TIP
  );
  const middleCurled = isFingerCurled(
    landmarks,
    LANDMARK.MIDDLE_MCP,
    LANDMARK.MIDDLE_PIP,
    LANDMARK.MIDDLE_TIP
  );
  const ringCurled = isFingerCurled(
    landmarks,
    LANDMARK.RING_MCP,
    LANDMARK.RING_PIP,
    LANDMARK.RING_TIP
  );
  const pinkyCurled = isFingerCurled(
    landmarks,
    LANDMARK.PINKY_MCP,
    LANDMARK.PINKY_PIP,
    LANDMARK.PINKY_TIP
  );

  if (indexUp && middleCurled && ringCurled && pinkyCurled) {
    return MODE.DRAW;
  }
  return MODE.IDLE;
}

/**
 * Requires a candidate gesture to persist for a few frames before switching,
 * preventing jittery mode flips and accidental stroke breaks.
 */
export class GestureDebouncer {
  constructor(options = {}) {
    this.enterHoldFrames = options.enterHoldFrames ?? CONFIG.gesture.enterHoldFrames;
    this.exitHoldFrames = options.exitHoldFrames ?? CONFIG.gesture.exitHoldFrames;
    this.mode = MODE.IDLE;
    this.candidate = MODE.IDLE;
    this.candidateFrames = 0;
  }

  update(rawMode) {
    if (rawMode === this.mode) {
      this.candidate = this.mode;
      this.candidateFrames = 0;
      return this.mode;
    }

    if (rawMode !== this.candidate) {
      this.candidate = rawMode;
      this.candidateFrames = 1;
    } else {
      this.candidateFrames += 1;
    }

    const requiredFrames =
      this.candidate === MODE.IDLE ? this.exitHoldFrames : this.enterHoldFrames;

    if (this.candidateFrames >= requiredFrames) {
      this.mode = this.candidate;
      this.candidateFrames = 0;
    }

    return this.mode;
  }

  reset() {
    this.mode = MODE.IDLE;
    this.candidate = MODE.IDLE;
    this.candidateFrames = 0;
  }
}
