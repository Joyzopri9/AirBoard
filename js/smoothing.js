import { CONFIG } from "./config.js";

class LowPassFilter {
  constructor() {
    this.initialized = false;
    this.y = 0;
  }

  filter(value, alpha) {
    if (!this.initialized) {
      this.initialized = true;
      this.y = value;
      return value;
    }
    this.y = alpha * value + (1 - alpha) * this.y;
    return this.y;
  }

  last() {
    return this.y;
  }

  hasValue() {
    return this.initialized;
  }

  reset() {
    this.initialized = false;
    this.y = 0;
  }
}

function smoothingFactor(dt, cutoffHz) {
  const r = 2 * Math.PI * cutoffHz * dt;
  return r / (r + 1);
}

class OneEuroAxis {
  constructor(minCutoff, beta, dCutoff) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter();
    this.dxFilter = new LowPassFilter();
  }

  filter(value, dt) {
    if (!this.xFilter.hasValue()) {
      return this.xFilter.filter(value, 1);
    }

    const dx = (value - this.xFilter.last()) / dt;
    const edx = this.dxFilter.filter(dx, smoothingFactor(dt, this.dCutoff));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filter(value, smoothingFactor(dt, cutoff));
  }

  reset() {
    this.xFilter.reset();
    this.dxFilter.reset();
  }
}

/**
 * 2D One Euro Filter (Casiez, Roussel, Vogel 2012) for smooth, low-lag
 * fingertip tracking across varying speeds and frame rates.
 */
export class OneEuroFilter2D {
  constructor(options = {}) {
    const minCutoff = options.minCutoff ?? CONFIG.smoothing.minCutoff;
    const beta = options.beta ?? CONFIG.smoothing.beta;
    const dCutoff = options.dCutoff ?? CONFIG.smoothing.dCutoff;
    this.x = new OneEuroAxis(minCutoff, beta, dCutoff);
    this.y = new OneEuroAxis(minCutoff, beta, dCutoff);
    this.lastTimeMs = null;
  }

  update(point, nowMs = performance.now()) {
    let dt = 1 / 30;
    if (this.lastTimeMs !== null) {
      dt = (nowMs - this.lastTimeMs) / 1000;
      dt = Math.min(Math.max(dt, 1 / 120), 1 / 10);
    }
    this.lastTimeMs = nowMs;

    return {
      x: this.x.filter(point.x, dt),
      y: this.y.filter(point.y, dt),
    };
  }

  reset() {
    this.x.reset();
    this.y.reset();
    this.lastTimeMs = null;
  }
}
