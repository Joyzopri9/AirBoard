import { CONFIG } from "./config.js";
import { MODE } from "./gestures.js";
import { StrokeSession } from "./strokeSession.js";

/**
 * Coordinates one hand's full gesture state machine:
 * - DRAW (index up, with pre-roll, tail holdback, and 150ms dropout bridging)
 * - GRAB (pinch to grab and move any stroke under the pinch midpoint)
 * - PALM -> ERASE (open palm held still for 0.5 s with progress ring & eraser circle)
 * - IDLE (everything else)
 */
export class HandController {
  constructor(handId, color, store, options = {}) {
    this.handId = handId;
    this.color = color;
    this.store = store;
    this.session = new StrokeSession(handId, color, store, options);

    this.grabEnterFrames = options.grabEnterFrames ?? CONFIG.gesture.grabEnterFrames;
    this.grabExitFrames = options.grabExitFrames ?? CONFIG.gesture.grabExitFrames;
    this.grabHitRadiusNorm = options.grabHitRadiusNorm ?? CONFIG.tools.grabHitRadiusNorm;
    this.eraseHoldMs = options.eraseHoldMs ?? CONFIG.tools.eraseHoldMs;
    this.eraseStillToleranceNorm =
      options.eraseStillToleranceNorm ?? CONFIG.tools.eraseStillToleranceNorm;
    this.eraseRadiusNorm = options.eraseRadiusNorm ?? CONFIG.tools.eraseRadiusNorm;

    this.mode = MODE.IDLE;
    this.grabEnterCount = 0;
    this.grabExitCount = 0;

    this.palmHoldStartMs = null;
    this.palmAnchor = null;
    this.eraseProgress = 0;
    this.eraserCenter = null;
    this.erasing = false;
  }

  setColor(hex) {
    this.color = hex;
    this.session.color = hex;
  }

  update({ rawMode, drawPoint, grabPoint, palmPoint, nowMs, minDistNorm, strokeSize }) {
    let staticDirty = false;
    let activeDirty = false;
    let historyDirty = false;

    // 1. Handle active GRAB state
    if (this.mode === MODE.GRAB) {
      if (rawMode === MODE.GRAB) {
        this.grabExitCount = 0;
        if (this.store.updateGrab(this.handId, grabPoint)) {
          activeDirty = true;
        }
        return { mode: this.mode, staticDirty, activeDirty, historyDirty };
      }

      this.grabExitCount += 1;
      if (this.grabExitCount < this.grabExitFrames) {
        return { mode: this.mode, staticDirty, activeDirty, historyDirty };
      }

      this._releaseGrab();
      this.mode = MODE.IDLE;
      staticDirty = true;
      activeDirty = true;
      historyDirty = true;
    }

    // 2. Handle active ERASE state
    if (this.mode === MODE.ERASE) {
      if (rawMode === MODE.PALM) {
        this.eraserCenter = palmPoint;
        const removed = this.store.eraseNear(palmPoint, this.eraseRadiusNorm);
        if (removed > 0) {
          staticDirty = true;
          historyDirty = true;
        }
        return { mode: this.mode, staticDirty, activeDirty, historyDirty };
      }

      this._resetPalm();
      this.mode = MODE.IDLE;
    }

    // 3. Entering GRAB from IDLE / PALM (or cleanly ending DRAW first)
    if (rawMode === MODE.GRAB) {
      this._resetPalm();
      this.grabEnterCount += 1;
      if (this.grabEnterCount >= this.grabEnterFrames) {
        if (this.session.mode === MODE.DRAW || this.store.hasActiveStroke(this.handId)) {
          const endRes = this.session.onHandLost(nowMs);
          if (endRes.staticDirty) staticDirty = true;
          if (endRes.activeDirty) activeDirty = true;
          historyDirty = true;
        }
        this.grabEnterCount = 0;
        this.grabExitCount = 0;
        this.mode = MODE.GRAB;
        const grabbed = this.store.beginGrab(this.handId, grabPoint, this.grabHitRadiusNorm);
        if (grabbed) {
          staticDirty = true;
          activeDirty = true;
        }
        return { mode: this.mode, staticDirty, activeDirty, historyDirty };
      }
    } else {
      this.grabEnterCount = 0;
    }

    // 4. Charging PALM hold-still timer (0.5 s) before activating ERASE
    if (rawMode === MODE.PALM && this.session.mode !== MODE.DRAW) {
      this.eraserCenter = palmPoint;
      if (!this.palmAnchor) {
        this.palmAnchor = { x: palmPoint.x, y: palmPoint.y };
        this.palmHoldStartMs = nowMs;
        this.eraseProgress = 0;
      } else {
        const drift = Math.hypot(
          palmPoint.x - this.palmAnchor.x,
          palmPoint.y - this.palmAnchor.y
        );
        if (drift > this.eraseStillToleranceNorm) {
          // Hand moved — restart the 0.5 s hold-still timer
          this.palmAnchor = { x: palmPoint.x, y: palmPoint.y };
          this.palmHoldStartMs = nowMs;
          this.eraseProgress = 0;
        } else {
          this.eraseProgress = Math.min(
            1,
            (nowMs - this.palmHoldStartMs) / Math.max(this.eraseHoldMs, 1)
          );
          if (this.eraseProgress >= 1) {
            this.mode = MODE.ERASE;
            this.erasing = true;
            const removed = this.store.eraseNear(palmPoint, this.eraseRadiusNorm);
            if (removed > 0) {
              staticDirty = true;
              historyDirty = true;
            }
            return { mode: this.mode, staticDirty, activeDirty, historyDirty };
          }
        }
      }
      this.mode = MODE.PALM;
      return { mode: this.mode, staticDirty, activeDirty, historyDirty };
    } else if (rawMode !== MODE.PALM) {
      this._resetPalm();
    }

    // 5. Fallback to DRAW / IDLE stroke session
    const sessionRes = this.session.update({
      rawMode: rawMode === MODE.DRAW ? MODE.DRAW : MODE.IDLE,
      point: drawPoint,
      nowMs,
      minDistNorm,
      strokeSize,
    });
    if (sessionRes.staticDirty) {
      staticDirty = true;
      historyDirty = true;
    }
    if (sessionRes.activeDirty) activeDirty = true;
    this.mode = sessionRes.mode;

    return { mode: this.mode, staticDirty, activeDirty, historyDirty };
  }

  onHandLost(nowMs) {
    let staticDirty = false;
    let activeDirty = false;
    let historyDirty = false;

    if (this.store.hasGrab(this.handId)) {
      this.store.endGrab(this.handId);
      staticDirty = true;
      activeDirty = true;
      historyDirty = true;
    }

    this._resetPalm();
    this.grabEnterCount = 0;
    this.grabExitCount = 0;

    const endRes = this.session.onHandLost(nowMs);
    if (endRes.staticDirty) {
      staticDirty = true;
      historyDirty = true;
    }
    if (endRes.activeDirty) activeDirty = true;
    this.mode = MODE.IDLE;

    return { staticDirty, activeDirty, historyDirty };
  }

  reset(reason = "cleared") {
    this.store.endGrab(this.handId);
    this._resetPalm();
    this.grabEnterCount = 0;
    this.grabExitCount = 0;
    this.session.reset(reason);
    this.mode = MODE.IDLE;
  }

  _releaseGrab() {
    this.grabEnterCount = 0;
    this.grabExitCount = 0;
    this.store.endGrab(this.handId);
  }

  _resetPalm() {
    this.palmAnchor = null;
    this.palmHoldStartMs = null;
    this.eraseProgress = 0;
    this.eraserCenter = null;
    this.erasing = false;
  }
}
