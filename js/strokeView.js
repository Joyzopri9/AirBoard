import {
  getVideoCoverRect,
  mapMirroredPointToCanvas,
  resizeCanvasToDisplaySize,
} from "./landmarkView.js";

function drawNeonStroke(ctx, stroke, rect, isGrabbed = false) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  if (pts.length === 1) {
    const p = mapMirroredPointToCanvas(pts[0], rect);
    const radius = Math.max(stroke.size * 0.55, 2.5);

    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = stroke.color;
    ctx.shadowColor = stroke.color;
    ctx.shadowBlur = stroke.size * (isGrabbed ? 3.8 : 2.8);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(radius * 0.45, 1.2), 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.shadowBlur = 0;
    ctx.fill();
    return;
  }

  const mapped = pts.map((p) => mapMirroredPointToCanvas(p, rect));

  // Build smoothed quadratic Bezier path once
  ctx.beginPath();
  ctx.moveTo(mapped[0].x, mapped[0].y);
  for (let i = 1; i < mapped.length - 1; i++) {
    const midX = (mapped[i].x + mapped[i + 1].x) * 0.5;
    const midY = (mapped[i].y + mapped[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(mapped[i].x, mapped[i].y, midX, midY);
  }
  const last = mapped[mapped.length - 1];
  ctx.lineTo(last.x, last.y);

  // Subtle selection halo while grabbed
  if (isGrabbed) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = stroke.size + 8;
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 16;
    ctx.stroke();
  }

  // Outer neon glow pass
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.shadowColor = stroke.color;
  ctx.shadowBlur = Math.max(12, stroke.size * 2.6);
  ctx.stroke();

  // Bright inner core pass
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = Math.max(1.4, stroke.size * 0.34);
  ctx.shadowBlur = 0;
  ctx.stroke();
}

export function renderStrokes(ctx, strokes, videoEl, canvas, options = {}) {
  const { width, height, dpr } = resizeCanvasToDisplaySize(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!strokes || strokes.length === 0) {
    return;
  }

  const rect = getVideoCoverRect(
    videoEl.videoWidth,
    videoEl.videoHeight,
    width,
    height
  );
  const grabbedIds = options.grabbedIds ?? null;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const stroke of strokes) {
    const isGrabbed = Boolean(grabbedIds && grabbedIds.has(stroke.id));
    drawNeonStroke(ctx, stroke, rect, isGrabbed);
  }

  ctx.restore();
}
