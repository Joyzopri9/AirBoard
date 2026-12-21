import { CONFIG } from "./config.js";

/**
 * Velocity-aware exponential moving average for 2D normalized coordinates.
 * Smooths slow jitter heavily while staying responsive during fast strokes.
 */
export class PointSmoother {
  constructor(options = {}) {
    this.minAlpha = options.minAlpha ?? CONFIG.smoothing.minAlpha;
    this.maxAlpha = options.maxAlpha ?? CONFIG.smoothing.maxAlpha;
    this.speedScale = options.speedScale ?? CONFIG.smoothing.speedScale;
    this.current = null;
  }

  update(point) {
    if (!this.current) {
      this.current = { x: point.x, y: point.y };
      return { ...this.current };
    }

    const delta = Math.hypot(point.x - this.current.x, point.y - this.current.y);
    const t = Math.min(delta / this.speedScale, 1);
    const alpha = this.minAlpha + (this.maxAlpha - this.minAlpha) * t;

    this.current = {
      x: this.current.x + (point.x - this.current.x) * alpha,
      y: this.current.y + (point.y - this.current.y) * alpha,
    };

    return { ...this.current };
  }

  reset() {
    this.current = null;
  }
}
