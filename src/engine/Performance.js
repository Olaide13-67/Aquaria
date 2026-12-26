/**
 * AQUARIA — Performance Manager
 * Lightweight frame pacing, DPR budget capping, FPS smoothing, and
 * reduced-motion detection tailored for modest hardware (e.g. Intel i5-6300U).
 */

const MAX_DELTA_SECONDS = 0.05;
const MAX_BACKING_PIXELS = 2_400_000;
const STATS_INTERVAL_MS = 500;

export class Performance {
  constructor() {
    this.fps = 60;
    this.frameTimeMs = 16.67;
    this.rawDelta = 0.0167;
    this.delta = 0.0167;
    this.elapsed = 0;

    this._lastTimestamp = 0;
    this._lastStatsBroadcast = 0;
    this._smoothedFrameMs = 16.67;
    this._lowFpsAccumulator = 0;
    this._qualityTier = 'high';

    this._reducedMotionQuery =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    this.reducedMotion = this._reducedMotionQuery
      ? this._reducedMotionQuery.matches
      : false;

    this._onMotionChange = (event) => {
      this.reducedMotion = event.matches;
    };

    if (this._reducedMotionQuery?.addEventListener) {
      this._reducedMotionQuery.addEventListener('change', this._onMotionChange);
    }
  }

  /**
   * Compute a hardware-friendly device pixel ratio that preserves sharpness
   * while preventing oversized backing stores on HiDPI laptops or 4K monitors.
   */
  getSafeDpr(width, height) {
    const nativeDpr = Math.max(1, window.devicePixelRatio || 1);
    const preferredCap = width < 768 ? 2 : 1.5;
    let dpr = Math.min(nativeDpr, preferredCap);

    const backingPixels = width * dpr * (height * dpr);
    if (backingPixels > MAX_BACKING_PIXELS) {
      dpr = Math.max(1, Math.sqrt(MAX_BACKING_PIXELS / Math.max(1, width * height)));
    }

    return Math.round(dpr * 100) / 100;
  }

  /**
   * Reset timing reference when resuming from pause or background tab.
   */
  resetClock() {
    this._lastTimestamp = 0;
  }

  /**
   * Advance timing for the current animation frame.
   * Returns clamped delta time in seconds.
   */
  tick(timestamp) {
    if (this._lastTimestamp === 0) {
      this._lastTimestamp = timestamp;
      this.delta = 0.016;
      return this.delta;
    }

    const elapsedMs = Math.max(0, timestamp - this._lastTimestamp);
    this._lastTimestamp = timestamp;

    this.rawDelta = elapsedMs / 1000;
    this.delta = Math.min(this.rawDelta, MAX_DELTA_SECONDS);
    this.elapsed += this.delta;

    // Ignore extreme spikes caused by OS sleep or tab switching in FPS smoothing.
    if (elapsedMs > 0 && elapsedMs < 250) {
      this._smoothedFrameMs = this._smoothedFrameMs * 0.9 + elapsedMs * 0.1;
      this.frameTimeMs = this._smoothedFrameMs;
      this.fps = Math.min(120, Math.round(1000 / Math.max(1, this._smoothedFrameMs)));
    }

    this._evaluateQuality(this.rawDelta);
    return this.delta;
  }

  _evaluateQuality(dt) {
    if (this.reducedMotion) {
      this._qualityTier = 'low';
      return;
    }

    if (this.fps < 36) {
      this._lowFpsAccumulator += dt;
      if (this._lowFpsAccumulator > 4) {
        this._qualityTier = 'low';
      } else if (this._lowFpsAccumulator > 2 && this._qualityTier === 'high') {
        this._qualityTier = 'balanced';
      }
    } else if (this.fps > 52) {
      this._lowFpsAccumulator = Math.max(0, this._lowFpsAccumulator - dt * 0.5);
    }
  }

  get qualityTier() {
    return this._qualityTier;
  }

  /**
   * Motion scale factor for gentle comfort mode when reduced motion is enabled.
   */
  get motionScale() {
    return this.reducedMotion ? 0.25 : 1;
  }

  /**
   * Check whether a throttled DOM telemetry update should be emitted.
   */
  shouldUpdateStats(timestamp) {
    if (timestamp - this._lastStatsBroadcast >= STATS_INTERVAL_MS) {
      this._lastStatsBroadcast = timestamp;
      return true;
    }
    return false;
  }

  /**
   * Recommend a balanced particle budget scaled by viewport area and quality tier.
   */
  getParticleBudget(width, height) {
    const areaFactor = Math.min(1.2, Math.max(0.55, (width * height) / (1280 * 720)));
    const tierMultiplier =
      this._qualityTier === 'low' ? 0.55 : this._qualityTier === 'balanced' ? 0.8 : 1;

    return {
      snow: Math.round(78 * areaFactor * tierMultiplier),
      plankton: Math.round(32 * areaFactor * tierMultiplier),
      bubbles: Math.round(22 * areaFactor * tierMultiplier),
    };
  }

  dispose() {
    if (this._reducedMotionQuery?.removeEventListener) {
      this._reducedMotionQuery.removeEventListener('change', this._onMotionChange);
    }
  }
}
