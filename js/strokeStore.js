import { distanceToStroke } from "./geometry.js";

/**
 * Stores strokes as structured data (not just canvas pixels), supporting
 * simultaneous active strokes, grab-moving, erasing, and full undo history.
 * Points are stored in mirrored normalized video coordinates (0..1).
 */
export class StrokeStore {
  constructor() {
    this.nextId = 1;
    this.strokes = [];
    this.activeByHand = new Map();
    this.grabbedByHand = new Map(); // handId -> { stroke, dx, dy }
    this.history = [];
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

  endStroke(handId, recordHistory = true) {
    const stroke = this.activeByHand.get(handId);
    if (!stroke) return null;

    this.activeByHand.delete(handId);
    if (stroke.points.length > 0) {
      this.strokes.push(stroke);
      if (recordHistory) {
        this.history.push({ type: "add", strokeId: stroke.id });
      }
      return stroke;
    }
    return null;
  }

  /**
   * Pulls a recently finished stroke back into active drawing to bridge
   * brief tracking or gesture dropouts (removes duplicate add entry).
   */
  resumeStroke(handId, stroke) {
    const idx = this.strokes.indexOf(stroke);
    if (idx === -1) return false;
    this.strokes.splice(idx, 1);

    // Pop matching trailing history entry so Undo stays clean
    for (let i = this.history.length - 1; i >= 0; i--) {
      const entry = this.history[i];
      if (entry.type === "add" && entry.strokeId === stroke.id) {
        this.history.splice(i, 1);
        break;
      }
    }

    this.activeByHand.set(handId, stroke);
    return true;
  }

  findStrokeNear(point, maxDistNorm) {
    // Search newest first so topmost stroke wins
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const s = this.strokes[i];
      if (this._isStrokeGrabbed(s.id)) continue;
      if (distanceToStroke(point, s) <= maxDistNorm) {
        return s;
      }
    }
    return null;
  }

  beginGrab(handId, point, maxDistNorm) {
    if (this.grabbedByHand.has(handId)) return null;
    const stroke = this.findStrokeNear(point, maxDistNorm);
    if (!stroke) return null;

    const idx = this.strokes.indexOf(stroke);
    if (idx !== -1) {
      this.strokes.splice(idx, 1);
    }

    this.grabbedByHand.set(handId, {
      stroke,
      origPoints: stroke.points.map((p) => ({ x: p.x, y: p.y })),
      lastPoint: { x: point.x, y: point.y },
      dx: 0,
      dy: 0,
    });
    return stroke;
  }

  updateGrab(handId, point) {
    const grab = this.grabbedByHand.get(handId);
    if (!grab) return false;

    const stepDx = point.x - grab.lastPoint.x;
    const stepDy = point.y - grab.lastPoint.y;
    if (Math.hypot(stepDx, stepDy) < 1e-5) return false;

    grab.lastPoint = { x: point.x, y: point.y };
    grab.dx += stepDx;
    grab.dy += stepDy;
    for (let i = 0; i < grab.stroke.points.length; i++) {
      grab.stroke.points[i].x = grab.origPoints[i].x + grab.dx;
      grab.stroke.points[i].y = grab.origPoints[i].y + grab.dy;
    }
    return true;
  }

  endGrab(handId) {
    const grab = this.grabbedByHand.get(handId);
    if (!grab) return null;

    this.grabbedByHand.delete(handId);
    this.strokes.push(grab.stroke);

    if (Math.hypot(grab.dx, grab.dy) > 0.002) {
      this.history.push({
        type: "move",
        strokeId: grab.stroke.id,
        dx: grab.dx,
        dy: grab.dy,
      });
    }
    return grab.stroke;
  }

  hasGrab(handId) {
    return this.grabbedByHand.has(handId);
  }

  eraseNear(point, radiusNorm) {
    let removed = 0;
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      const s = this.strokes[i];
      if (this._isStrokeGrabbed(s.id)) continue;
      if (distanceToStroke(point, s) <= radiusNorm) {
        this.strokes.splice(i, 1);
        this.history.push({ type: "erase", stroke: s, index: i });
        removed += 1;
      }
    }
    return removed;
  }

  undo() {
    while (this.history.length > 0) {
      const action = this.history.pop();

      if (action.type === "add") {
        const idx = this.strokes.findIndex((s) => s.id === action.strokeId);
        if (idx !== -1) {
          this.strokes.splice(idx, 1);
          return true;
        }
      } else if (action.type === "erase") {
        const insertAt = Math.min(action.index, this.strokes.length);
        this.strokes.splice(insertAt, 0, action.stroke);
        return true;
      } else if (action.type === "move") {
        const stroke = this.strokes.find((s) => s.id === action.strokeId);
        if (stroke) {
          for (const p of stroke.points) {
            p.x -= action.dx;
            p.y -= action.dy;
          }
          return true;
        }
      } else if (action.type === "clear") {
        this.strokes = action.strokes;
        return true;
      }
    }
    return false;
  }

  canUndo() {
    return this.history.length > 0;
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

  getDynamicStrokes() {
    const list = [];
    for (const stroke of this.activeByHand.values()) {
      list.push(stroke);
    }
    for (const grab of this.grabbedByHand.values()) {
      list.push(grab.stroke);
    }
    return list;
  }

  getGrabbedIds() {
    const ids = new Set();
    for (const grab of this.grabbedByHand.values()) {
      ids.add(grab.stroke.id);
    }
    return ids;
  }

  clear() {
    if (this.strokes.length > 0) {
      this.history.push({ type: "clear", strokes: [...this.strokes] });
    }
    this.strokes = [];
    this.activeByHand.clear();
    this.grabbedByHand.clear();
  }

  count() {
    return this.strokes.length + this.activeByHand.size + this.grabbedByHand.size;
  }

  _isStrokeGrabbed(strokeId) {
    for (const grab of this.grabbedByHand.values()) {
      if (grab.stroke.id === strokeId) return true;
    }
    return false;
  }
}
