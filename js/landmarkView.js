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

function drawEraserOverlay(ctx, hand, rect) {
  if (!hand.eraserCenter) return;
  if (hand.mode !== MODE.PALM && hand.mode !== MODE.ERASE) return;

  const center = mapMirroredPointToCanvas(hand.eraserCenter, rect);
  const radiusPx = hand.eraseRadiusNorm * Math.min(rect.drawW, rect.drawH);

  ctx.save();
  if (hand.mode === MODE.PALM) {
    // Subtle preview ring + glowing 0.5 s hold-still progress arc
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 190, 59, 0.35)";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    const progress = Math.max(0, Math.min(1, hand.eraseProgress || 0));
    if (progress > 0) {
      ctx.beginPath();
      ctx.arc(
        center.x,
        center.y,
        radiusPx,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * progress
      );
      ctx.strokeStyle = "#ffbe3b";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.shadowColor = "#ffbe3b";
      ctx.shadowBlur = 12;
      ctx.stroke();
    }

    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffe08a";
    ctx.shadowBlur = 0;
    ctx.fillText("HOLD TO ERASE", center.x, center.y - radiusPx - 8);
  } else {
    // Active eraser circle
    ctx.beginPath();
    ctx.arc(center.x, center.y, radiusPx, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 77, 109, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "#ff4d6d";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#ff4d6d";
    ctx.shadowBlur = 16;
    ctx.stroke();

    ctx.font = "700 11px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ff9fb0";
    ctx.shadowBlur = 0;
    ctx.fillText("ERASING", center.x, center.y - radiusPx - 8);
  }
  ctx.restore();
}

function drawSingleHand(ctx, hand, rect, showDebug) {
  const { landmarks, color, mode, cursorPoint, grabPoint, labelShort } = hand;
  const isDrawing = mode === MODE.DRAW;
  const isGrabbing = mode === MODE.GRAB;
  const points = landmarks.map((lm) => mapLandmarkToCanvas(lm, rect));

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Skeleton bones
  ctx.globalAlpha = isDrawing || isGrabbing ? 0.9 : 0.58;
  ctx.strokeStyle = isGrabbing ? "#ffe047" : color;
  ctx.lineWidth = isDrawing || isGrabbing ? 2.6 : 2;
  ctx.shadowColor = isGrabbing ? "#ffe047" : color;
  ctx.shadowBlur = isDrawing || isGrabbing ? 10 : 5;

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

  // Active cursor reticle (index tip when drawing/idle, pinch midpoint when grabbing)
  ctx.globalAlpha = 1;
  if (isGrabbing && grabPoint) {
    const gp = mapMirroredPointToCanvas(grabPoint, rect);
    ctx.beginPath();
    ctx.arc(gp.x, gp.y, 14, 0, Math.PI * 2);
    ctx.strokeStyle = "#ffe047";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#ffe047";
    ctx.shadowBlur = 16;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(gp.x, gp.y, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  } else {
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
  }

  drawEraserOverlay(ctx, hand, rect);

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
