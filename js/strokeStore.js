/**
 * Stores strokes as structured data (not just canvas pixels), supporting
 * simultaneous active strokes from multiple hands.
 * Points are stored in mirrored normalized video coordinates (0..1).
 */
export class StrokeStore {
  constructor() {
    this.nextId = 1;
    this.strokes = [];
    this.activeByHand = new Map();
  }

  startStroke(handId, point, { color, size }) {
    if (this.activeByHand.has(handId)) {
      this.endStroke(handId);
    }

    const stroke = {
      id: this.nextId++,
      handId,
      color,
      size,
      points: [{ x: point.x, y: point.y }],
      shape: null,
      rawPoints: null,
      createdAt: Date.now(),
    };

    this.activeByHand.set(handId, stroke);
    return stroke;
  }

  appendPoint(handId, point, minDistNorm = 0.002) {
    const stroke = this.activeByHand.get(handId);
    if (!stroke) return false;

    const last = stroke.points[stroke.points.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < minDistNorm) {
      return false;
    }

    stroke.points.push({ x: point.x, y: point.y });
    return true;
  }

  endStroke(handId) {
    const stroke = this.activeByHand.get(handId);
    if (!stroke) return null;

    this.activeByHand.delete(handId);
    if (stroke.points.length > 0) {
      this.strokes.push(stroke);
      return stroke;
    }
    return null;
  }

  /**
   * Pulls a recently finished stroke back into active drawing to bridge
   * brief tracking or gesture dropouts.
   */
  resumeStroke(handId, stroke) {
    const idx = this.strokes.indexOf(stroke);
    if (idx === -1) return false;
    this.strokes.splice(idx, 1);
    this.activeByHand.set(handId, stroke);
    return true;
  }

  hasActiveStroke(handId) {
    return this.activeByHand.has(handId);
  }

  getActiveStroke(handId) {
    return this.activeByHand.get(handId) ?? null;
  }

  getCommittedStrokes() {
    return this.strokes;
  }

  getActiveStrokes() {
    return [...this.activeByHand.values()];
  }

  getRenderableStrokes() {
    if (this.activeByHand.size === 0) {
      return this.strokes;
    }
    return [...this.strokes, ...this.activeByHand.values()];
  }

  clear() {
    this.strokes = [];
    this.activeByHand.clear();
  }

  count() {
    return this.strokes.length + this.activeByHand.size;
  }
}
