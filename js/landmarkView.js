import { HAND_CONNECTIONS, LANDMARK } from "./config.js";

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

export function drawLandmarks(ctx, landmarks, videoEl, canvas, color = "#22f3ff") {
  const { width, height, dpr } = resizeCanvasToDisplaySize(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!landmarks) {
    return;
  }

  const rect = getVideoCoverRect(
    videoEl.videoWidth,
    videoEl.videoHeight,
    width,
    height
  );
  const points = landmarks.map((lm) => mapLandmarkToCanvas(lm, rect));

  // Glowing hand skeleton lines
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;

  ctx.beginPath();
  for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
    const a = points[startIdx];
    const b = points[endIdx];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  // Landmark dots
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const isTip =
      i === LANDMARK.THUMB_TIP ||
      i === LANDMARK.INDEX_TIP ||
      i === LANDMARK.MIDDLE_TIP ||
      i === LANDMARK.RING_TIP ||
      i === LANDMARK.PINKY_TIP;

    ctx.beginPath();
    ctx.arc(p.x, p.y, isTip ? 5 : 3, 0, Math.PI * 2);
    ctx.fillStyle = isTip ? "#ffffff" : color;
    ctx.fill();
  }

  // Emphasized index fingertip reticle
  const indexTip = points[LANDMARK.INDEX_TIP];
  ctx.beginPath();
  ctx.arc(indexTip.x, indexTip.y, 12, 0, Math.PI * 2);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.stroke();

  ctx.restore();
}
