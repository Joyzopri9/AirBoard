import { CONFIG, LANDMARK } from "./config.js";

export const MODE = {
  IDLE: "IDLE",
  DRAW: "DRAW",
  GRAB: "GRAB",
  PALM: "PALM",
  ERASE: "ERASE",
};

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Interior joint angle at vertex `b` in degrees (0..180).
 * Scale- and rotation-invariant across hand tilts.
 */
export function jointAngleDeg(a, b, c) {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (mag < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Hand size reference (wrist to middle-finger MCP) used to scale
 * distance thresholds (pinch, index extension, etc.) across camera depths.
 */
export function getHandScale(landmarks) {
  return Math.max(dist(landmarks[LANDMARK.WRIST], landmarks[LANDMARK.MIDDLE_MCP]), 0.001);
}

export function getPinchRatio(landmarks) {
  const scale = getHandScale(landmarks);
  return dist(landmarks[LANDMARK.THUMB_TIP], landmarks[LANDMARK.INDEX_TIP]) / scale;
}

export function getPinchMidpointMirrored(landmarks) {
  const t = landmarks[LANDMARK.THUMB_TIP];
  const i = landmarks[LANDMARK.INDEX_TIP];
  return {
    x: 1 - (t.x + i.x) * 0.5,
    y: (t.y + i.y) * 0.5,
  };
}

export function getPalmCenterMirrored(landmarks) {
  const indices = [
    LANDMARK.WRIST,
    LANDMARK.INDEX_MCP,
    LANDMARK.MIDDLE_MCP,
    LANDMARK.RING_MCP,
    LANDMARK.PINKY_MCP,
  ];
  let sumX = 0;
  let sumY = 0;
  for (const idx of indices) {
    sumX += landmarks[idx].x;
    sumY += landmarks[idx].y;
  }
  const n = indices.length;
  return { x: 1 - sumX / n, y: sumY / n };
}

export function getFingerMetrics(landmarks, mcpIdx, pipIdx, dipIdx, tipIdx) {
  const scale = getHandScale(landmarks);
  const wrist = landmarks[LANDMARK.WRIST];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const dip = landmarks[dipIdx];
  const tip = landmarks[tipIdx];

  const tipToWrist = dist(tip, wrist);
  const pipToWrist = dist(pip, wrist);
  const mcpDist = dist(tip, mcp) / scale;
  const extRatio = tipToWrist / Math.max(pipToWrist, 0.001);
  const pipAngle = jointAngleDeg(mcp, pip, dip);
  const dipAngle = jointAngleDeg(pip, dip, tip);

  return { pipAngle, dipAngle, extRatio, mcpDist, scale };
}

/**
 * Classifies one hand's pose with hysteresis and hand-size scaling:
 * - Thumb + index pinched -> GRAB
 * - Open palm (4 fingers extended) -> PALM (becomes ERASE after 0.5 s still)
 * - Only index finger up -> DRAW
 * - Anything else -> IDLE
 */
export function classifyGesture(landmarks, currentMode = MODE.IDLE) {
  if (!landmarks || landmarks.length < 21) {
    return { mode: MODE.IDLE, metrics: null };
  }

  const g = CONFIG.gesture;
  const pinchRatio = getPinchRatio(landmarks);
  const index = getFingerMetrics(
    landmarks,
    LANDMARK.INDEX_MCP,
    LANDMARK.INDEX_PIP,
    LANDMARK.INDEX_DIP,
    LANDMARK.INDEX_TIP
  );
  const middle = getFingerMetrics(
    landmarks,
    LANDMARK.MIDDLE_MCP,
    LANDMARK.MIDDLE_PIP,
    LANDMARK.MIDDLE_DIP,
    LANDMARK.MIDDLE_TIP
  );
  const ring = getFingerMetrics(
    landmarks,
    LANDMARK.RING_MCP,
    LANDMARK.RING_PIP,
    LANDMARK.RING_DIP,
    LANDMARK.RING_TIP
  );
  const pinky = getFingerMetrics(
    landmarks,
    LANDMARK.PINKY_MCP,
    LANDMARK.PINKY_PIP,
    LANDMARK.PINKY_DIP,
    LANDMARK.PINKY_TIP
  );

  const metrics = { index, middle, ring, pinky, pinchRatio };

  // 1. Pinch -> GRAB (checked first since index can remain fairly straight)
  const pinchThreshold =
    currentMode === MODE.GRAB ? g.pinchStopRatio : g.pinchStartRatio;
  if (pinchRatio <= pinchThreshold) {
    return { mode: MODE.GRAB, metrics };
  }

  // 2. Open palm -> PALM (charges ERASE when held still for 0.5 s)
  const isPalmActive = currentMode === MODE.PALM || currentMode === MODE.ERASE;
  const minPalmAngle = isPalmActive ? g.palmStopPipDeg : g.palmStartPipDeg;
  const minPalmExt = isPalmActive ? g.palmStopExtRatio : g.palmStartExtRatio;
  const allFourExtended = [index, middle, ring, pinky].every(
    (f) => f.pipAngle >= minPalmAngle && f.extRatio >= minPalmExt
  );
  if (allFourExtended) {
    return { mode: MODE.PALM, metrics };
  }

  // 3. Only index finger up -> DRAW (with hysteresis)
  const isContinuingDraw = currentMode === MODE.DRAW;
  const indexUp = isContinuingDraw
    ? index.pipAngle >= g.indexStopPipDeg &&
      index.extRatio >= g.indexStopExtRatio &&
      index.mcpDist >= g.indexStopMcpDistScale
    : index.pipAngle >= g.indexStartPipDeg &&
      index.extRatio >= g.indexStartExtRatio &&
      index.mcpDist >= g.indexStartMcpDistScale;

  const maxOtherAngle = isContinuingDraw ? g.otherStopMaxPipDeg : g.otherStartMaxPipDeg;
  const maxOtherExt = isContinuingDraw ? g.otherStopMaxExtRatio : g.otherStartMaxExtRatio;
  const othersNotExtended = [middle, ring, pinky].every(
    (f) => f.pipAngle < maxOtherAngle || f.extRatio < maxOtherExt
  );

  if (indexUp && othersNotExtended) {
    return { mode: MODE.DRAW, metrics };
  }

  return { mode: MODE.IDLE, metrics };
}
