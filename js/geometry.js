/**
 * Distance from point `p` to line segment `a -> b` in 2D.
 */
export function pointToSegmentDistance(p, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-9) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  const projX = a.x + t * abx;
  const projY = a.y + t * aby;
  return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Shortest distance from point `p` to a stroke's polyline.
 */
export function distanceToStroke(point, stroke) {
  const pts = stroke?.points;
  if (!pts || pts.length === 0) return Infinity;
  if (pts.length === 1) {
    return Math.hypot(point.x - pts[0].x, point.y - pts[0].y);
  }
  let minDist = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = pointToSegmentDistance(point, pts[i], pts[i + 1]);
    if (d < minDist) minDist = d;
  }
  return minDist;
}
