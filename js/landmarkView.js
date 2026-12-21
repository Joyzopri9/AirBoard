import { HAND_CONNECTIONS, LANDMARK } from "./config.js";
import { MODE } from "./gestures.js";

/**
 * Computes the drawn rectangle of an `object-fit: cover` video inside a stage box
 * so normalized landmarks stay locked to the rendered webcam image on any aspect ratio.
 */
export function getVideoCoverRect(videoW, videoH, stageW, stageH) {
  if (!videoW || !videoH || !stageW || !stageH) {
    return { offsetX: 0, offsetY: 0, drawW: stageW, drawH: stageH };
  }

  const videoRatio = videoW / videoH;
  const stageRatio = stageW / stageH;

  let drawW;
  let drawH;
  if (videoRatio > stageRatio) {
    drawH = stageH;
    drawW = stageH * videoRatio;
  } else {
    drawW = stageW;
    drawH = stageW / videoRatio;
  }

  return {
    offsetX: (stageW - drawW) / 2,
    offsetY: (stageH - drawH) / 2,
    drawW,
    drawH,
  };
}

export function mapLandmarkToCanvas(lm, rect) {
  return {
    x: rect.offsetX + (1 - lm.x) * rect.drawW,
    y: rect.offsetY + lm.y * rect.drawH,
  };
}

export function mapMirroredPointToCanvas(point, rect) {
  return {
    x: rect.offsetX + point.x * rect.drawW,
    y: rect.offsetY + point.y * rect.drawH,
  };
}

export function resizeCanvasToDisplaySize(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const targetW = Math.round(width * dpr);
  const targetH = Math.round(height * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  return { width, height, dpr };
}

function drawSingleHand(ctx, hand, rect, showDebug) {
  const { landmarks, color, mode, cursorPoint, labelShort } = hand;
  const isDrawing = mode === MODE.DRAW;
  const points = landmarks.map((lm) => mapLandmarkToCanvas(lm, rect));

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Skeleton bones
  ctx.globalAlpha = isDrawing ? 0.9 : 0.62;
  ctx.strokeStyle = color;
  ctx.lineWidth = isDrawing ? 2.6 : 2;
  ctx.shadowColor = color;
  ctx.shadowBlur = isDrawing ? 10 : 5;

  ctx.beginPath();
  for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
    const a = points[startIdx];
    const b = points[endIdx];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  // Landmark dots
  ctx.shadowBlur = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const isTip =
      i === LANDMARK.THUMB_TIP ||
      i === LANDMARK.INDEX_TIP ||
      i === LANDMARK.MIDDLE_TIP ||
      i === LANDMARK.RING_TIP ||
      i === LANDMARK.PINKY_TIP;

    ctx.beginPath();
    ctx.arc(p.x, p.y, isTip ? 4.5 : 2.6, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? "#ffffff" : color;
    ctx.fill();
  }

  // Smoothed index fingertip reticle
  ctx.globalAlpha = 1;
  const tip = cursorPoint
    ? mapMirroredPointToCanvas(cursorPoint, rect)
    : points[LANDMARK.INDEX_TIP];

  ctx.beginPath();
  ctx.arc(tip.x, tip.y, isDrawing ? 11 : 13, 0, Math.PI * 2);
  ctx.strokeStyle = isDrawing ? "#ffffff" : color;
  ctx.lineWidth = isDrawing ? 2.5 : 2;
  ctx.shadowColor = color;
  ctx.shadowBlur = isDrawing ? 16 : 9;
  ctx.stroke();

  if (isDrawing) {
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  if (showDebug && labelShort) {
    const wrist = points[LANDMARK.WRIST];
    ctx.shadowBlur = 0;
    ctx.font = "700 12px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = color;
    ctx.fillText(labelShort, wrist.x + 10, wrist.y + 4);
  }

  ctx.restore();
}

export function drawHands(ctx, hands, videoEl, canvas, options = {}) {
  const { width, height, dpr } = resizeCanvasToDisplaySize(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!hands || hands.length === 0) {
    return;
  }

  const rect = getVideoCoverRect(
    videoEl.videoWidth,
    videoEl.videoHeight,
    width,
    height
  );

  for (const hand of hands) {
    drawSingleHand(ctx, hand, rect, Boolean(options.showDebug));
  }
}
