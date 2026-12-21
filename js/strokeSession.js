import { CONFIG } from "./config.js";
import { MODE } from "./gestures.js";

/**
 * Per-hand stroke session controller:
 * - Pre-rolls candidate start points so confirming DRAW doesn't lose the stroke beginning.
 * - Holds back points during pose release so confirmed exits discard stray tails.
 * - Bridges brief tracking or gesture dropouts (<= 150 ms) if points stay close.
 */
export class StrokeSession {
  constructor(handId, color, store, options = {}) {
    this.handId = handId;
    this.color = color;
    this.store = store;

    this.enterHoldFrames = options.enterHoldFrames ?? CONFIG.gesture.enterHoldFrames;
    this.exitHoldFrames = options.exitHoldFrames ?? CONFIG.gesture.exitHoldFrames;
    this.bridgeWindowMs = options.bridgeWindowMs ?? CONFIG.stroke.bridgeWindowMs;
    this.bridgeMaxDistNorm = options.bridgeMaxDistNorm ?? CONFIG.stroke.bridgeMaxDistNorm;
    this.preRollMaxPoints = options.preRollMaxPoints ?? CONFIG.stroke.preRollMaxPoints;
    this.maxTailPoints = options.maxTailPoints ?? CONFIG.stroke.maxTailPoints;

    this.mode = MODE.IDLE;
    this.enterFrames = 0;
    this.exitFrames = 0;
    this.preRoll = [];
    this.pendingTail = [];

    this.bridgeStroke = null;
    this.bridgeEndedAt = -Infinity;
    this.lastEndReason = "none";
    this.bridgedCount = 0;
  }

  update({ rawMode, point, nowMs, minDistNorm, strokeSize }) {
    let staticDirty = false;
    let activeDirty = false;

    // Expire stale bridge window only when not actively accumulating a DRAW pre-roll
    if (
      this.bridgeStroke &&
      this.enterFrames === 0 &&
      nowMs - this.bridgeEndedAt > this.bridgeWindowMs
    ) {
      this.bridgeStroke = null;
      this.bridgeEndedAt = -Infinity;
    }

    if (this.mode === MODE.IDLE) {
      if (rawMode === MODE.DRAW) {
        this.enterFrames += 1;
        this._pushLimited(
          this.preRoll,
          { x: point.x, y: point.y, t: nowMs },
          this.preRollMaxPoints
        );

        if (this.enterFrames >= this.enterHoldFrames) {
          const result = this._enterDraw(point, nowMs, minDistNorm, strokeSize);
          staticDirty = result.staticDirty;
          activeDirty = result.activeDirty;
        }
      } else {
        this.enterFrames = 0;
        this.preRoll.length = 0;
      }
      return { mode: this.mode, staticDirty, activeDirty };
    }

    // Currently in DRAW mode
    if (rawMode === MODE.DRAW) {
      // Recovered from brief wobble -> flush any held-back tail points!
      if (this.exitFrames > 0 && this.pendingTail.length > 0) {
        for (const tp of this.pendingTail) {
          if (this.store.appendPoint(this.handId, tp, minDistNorm)) {
            activeDirty = true;
          }
        }
      }
      this.exitFrames = 0;
      this.pendingTail.length = 0;

      if (this.store.appendPoint(this.handId, point, minDistNorm)) {
        activeDirty = true;
      }
    } else {
      // Pose starting to release -> hold back points instead of drawing stray tails
      this.exitFrames += 1;
      this._pushLimited(this.pendingTail, { x: point.x, y: point.y }, this.maxTailPoints);

      if (this.exitFrames >= this.exitHoldFrames) {
        const ended = this._endActive("pose released", nowMs, true);
        staticDirty = ended;
        activeDirty = true;
      }
    }

    return { mode: this.mode, staticDirty, activeDirty };
  }

  onHandLost(nowMs) {
    this.enterFrames = 0;
    this.exitFrames = 0;
    this.preRoll.length = 0;
    this.pendingTail.length = 0;

    if (this.mode === MODE.DRAW || this.store.hasActiveStroke(this.handId)) {
      const staticDirty = this._endActive("hand lost", nowMs, true);
      return { staticDirty, activeDirty: true };
    }
    return { staticDirty: false, activeDirty: false };
  }

  reset(reason = "cleared") {
    this.mode = MODE.IDLE;
    this.enterFrames = 0;
    this.exitFrames = 0;
    this.preRoll.length = 0;
    this.pendingTail.length = 0;
    this.bridgeStroke = null;
    this.bridgeEndedAt = -Infinity;
    this.lastEndReason = reason;
  }

  _enterDraw(currentPoint, nowMs, minDistNorm, strokeSize) {
    this.mode = MODE.DRAW;
    this.enterFrames = 0;
    this.exitFrames = 0;
    this.pendingTail.length = 0;

    const seedPoints =
      this.preRoll.length > 0
        ? this.preRoll
        : [{ x: currentPoint.x, y: currentPoint.y, t: nowMs }];
    const startPt = seedPoints[0];
    const gapMs = startPt.t - this.bridgeEndedAt;

    // Attempt to bridge a brief recent dropout if gap time and distance are small
    if (this.bridgeStroke && gapMs <= this.bridgeWindowMs) {
      const pts = this.bridgeStroke.points;
      const lastCommitted = pts[pts.length - 1];
      const gapDist = lastCommitted
        ? Math.hypot(startPt.x - lastCommitted.x, startPt.y - lastCommitted.y)
        : Infinity;

      if (gapDist <= this.bridgeMaxDistNorm) {
        const resumed = this.store.resumeStroke(this.handId, this.bridgeStroke);
        this.bridgeStroke = null;
        this.bridgeEndedAt = -Infinity;
        if (resumed) {
          this.bridgedCount += 1;
          this.lastEndReason = `bridged (${Math.round(gapMs)}ms)`;
          for (const p of seedPoints) {
            this.store.appendPoint(this.handId, p, minDistNorm);
          }
          this.preRoll.length = 0;
          return { staticDirty: true, activeDirty: true };
        }
      } else {
        this.lastEndReason = `distance jump (${Math.round(gapDist * 100)}%)`;
      }
    }

    this.bridgeStroke = null;
    this.bridgeEndedAt = -Infinity;
    this.store.startStroke(this.handId, startPt, {
      color: this.color,
      size: strokeSize,
    });
    for (let i = 1; i < seedPoints.length; i++) {
      this.store.appendPoint(this.handId, seedPoints[i], minDistNorm);
    }
    this.preRoll.length = 0;
    return { staticDirty: false, activeDirty: true };
  }

  _endActive(reason, nowMs, allowBridge) {
    this.mode = MODE.IDLE;
    this.enterFrames = 0;
    this.exitFrames = 0;
    this.preRoll.length = 0;
    this.pendingTail.length = 0; // discard stray release tail!

    const stroke = this.store.endStroke(this.handId);
    this.lastEndReason = reason;

    if (stroke && allowBridge) {
      this.bridgeStroke = stroke;
      this.bridgeEndedAt = nowMs;
    } else {
      this.bridgeStroke = null;
      this.bridgeEndedAt = -Infinity;
    }

    return Boolean(stroke);
  }

  _pushLimited(arr, point, limit) {
    arr.push(point);
    if (arr.length > limit) {
      arr.shift();
    }
  }
}
