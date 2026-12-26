/**
 * AQUARIA — Core Simulation Orchestrator
 * Coordinates the Canvas 2D renderer, performance manager, lighting system,
 * underwater environment, safe resize observation, visibility handling, and
 * clean extension slots for future stages (fish, jellyfish, feeding, audio).
 */

import { Performance } from './Performance.js';
import { Renderer } from './Renderer.js';
import { Lighting, LIGHTING_PRESETS } from '../systems/Lighting.js';
import { Environment } from '../systems/Environment.js';

export const CURRENT_MODES = [
  { id: 'calm', label: 'Calm', strength: 0.48 },
  { id: 'gentle', label: 'Gentle', strength: 1.0 },
  { id: 'surge', label: 'Surge', strength: 1.85 },
];

export class Aquarium {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {HTMLElement} container
   * @param {{ onStats?: (stats: object) => void, onStateChange?: (state: object) => void }} [callbacks]
   */
  constructor(canvas, container, callbacks = {}) {
    this.canvas = canvas;
    this.container = container;
    this.onStats = callbacks.onStats || null;
    this.onStateChange = callbacks.onStateChange || null;
    this.onPauseChange = callbacks.onPauseChange || null;
    this.onVisibilityChange = callbacks.onVisibilityChange || null;

    const initialPrefs = callbacks.initialPreferences || {};

    this.performance = new Performance();
    this.renderer = new Renderer(canvas, this.performance);
    this.lighting = new Lighting(this.renderer, {
      presetId: initialPrefs.lightingPreset,
      intensity: initialPrefs.lightingIntensity,
      raysEnabled: initialPrefs.raysEnabled,
    });
    this.environment = new Environment(this.renderer, this.lighting);

    /**
     * Reserved extension slots for subsequent development stages:
     * - backEntities: distant schools, drifting deep jellyfish
     * - primaryEntities: active fish, interactive species
     * - foregroundEffects: feeding pellets, ripples, touch interactions
     */
    this.extensionSlots = {
      backEntities: [],
      primaryEntities: [],
      foregroundEffects: [],
    };

    this._rafId = null;
    this._userPaused = false;
    this._tabHidden = false;
    this._destroyed = false;
    this._resizeTimer = null;
    const foundCurrentIndex = CURRENT_MODES.findIndex((m) => m.id === initialPrefs.driftMode);
    this._currentIndex = foundCurrentIndex >= 0 ? foundCurrentIndex : 1;
    this.environment.setCurrentStrength(CURRENT_MODES[this._currentIndex].strength);
    this._lastFpsEmitted = null;

    this._loop = this._loop.bind(this);
    this._handleVisibilityChange = this._handleVisibilityChange.bind(this);
    this._handleWindowResize = this._handleWindowResize.bind(this);

    this._initResizeObserver();
    document.addEventListener('visibilitychange', this._handleVisibilityChange);
    window.addEventListener('resize', this._handleWindowResize, { passive: true });

    // Perform initial synchronous sizing and first static frame render.
    this._resizeNow();
    this._renderFrame();
  }

  /**
   * Register an external system/entity module into a future-stage layer slot.
   * Each module may optionally implement update(dt, ctx) and render(ctx, elapsed).
   */
  registerSystem(slot, system) {
    if (!this.extensionSlots[slot]) {
      throw new Error(`Unknown Aquarium render slot: ${slot}`);
    }
    this.extensionSlots[slot].push(system);
  }

  start() {
    if (this._destroyed || this._rafId !== null) return;
    if (this._userPaused || this._tabHidden) return;

    this.performance.resetClock();
    this._rafId = window.requestAnimationFrame(this._loop);
    this._notifyState();
  }

  stop() {
    if (this._rafId !== null) {
      window.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  togglePause() {
    this._userPaused = !this._userPaused;
    if (this._userPaused) {
      this.stop();
    } else if (!this._tabHidden) {
      this.start();
    }
    if (this.onPauseChange) {
      this.onPauseChange(this._userPaused);
    }
    this._notifyState();
    return this._userPaused;
  }

  setLightingPreset(presetId) {
    if (!this.lighting.setPreset(presetId)) return;
    this.environment.invalidate();
    const budget = this.performance.getParticleBudget(this.renderer.width, this.renderer.height);
    this.environment.rebuild(budget);
    this._renderFrame();
    this._notifyState();
  }

  setLightingIntensity(value) {
    const immediate = this._userPaused || this._rafId === null;
    if (!this.lighting.setIntensity(value, immediate)) return;
    if (immediate) {
      this._renderFrame();
    }
    this._notifyState();
  }

  toggleLightRays() {
    this.lighting.setRaysEnabled(!this.lighting.raysEnabled);
    if (this._userPaused) {
      this._renderFrame();
    }
    this._notifyState();
    return this.lighting.raysEnabled;
  }

  setCurrentMode(modeId) {
    const idx = CURRENT_MODES.findIndex((m) => m.id === modeId);
    if (idx < 0 || idx === this._currentIndex) return CURRENT_MODES[this._currentIndex];
    this._currentIndex = idx;
    const mode = CURRENT_MODES[this._currentIndex];
    this.environment.setCurrentStrength(mode.strength);
    this._notifyState();
    return mode;
  }

  cycleCurrent() {
    this._currentIndex = (this._currentIndex + 1) % CURRENT_MODES.length;
    const mode = CURRENT_MODES[this._currentIndex];
    this.environment.setCurrentStrength(mode.strength);
    this._notifyState();
    return mode;
  }

  getState() {
    const preset = LIGHTING_PRESETS[this.lighting.presetId];
    return {
      paused: this._userPaused,
      running: this._rafId !== null,
      lighting: this.lighting.presetId,
      lightingIntensity: this.lighting.targetIntensity,
      renderedIntensity: this.lighting.intensity,
      zoneLabel: preset.zoneLabel,
      raysEnabled: this.lighting.raysEnabled,
      currentMode: CURRENT_MODES[this._currentIndex],
      fps: this.performance.fps,
      qualityTier: this.performance.qualityTier,
    };
  }

  _notifyState() {
    if (this.onStateChange) {
      this.onStateChange(this.getState());
    }
  }

  _initResizeObserver() {
    if (typeof ResizeObserver === 'undefined') return;
    this._resizeObserver = new ResizeObserver(() => {
      this._scheduleResize();
    });
    this._resizeObserver.observe(this.container);
  }

  _handleWindowResize() {
    this._scheduleResize();
  }

  _scheduleResize() {
    if (this._resizeTimer !== null) {
      window.clearTimeout(this._resizeTimer);
    }
    this._resizeTimer = window.setTimeout(() => {
      this._resizeTimer = null;
      this._resizeNow();
    }, 60);
  }

  _resizeNow() {
    const rect = this.container.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    const changed = this.renderer.resize(width, height);

    if (changed) {
      this.lighting.invalidate();
      this.environment.invalidate();
      const budget = this.performance.getParticleBudget(this.renderer.width, this.renderer.height);
      this.environment.rebuild(budget);
      if (this._userPaused || this._rafId === null) {
        this._renderFrame();
      }
    }
  }

  _handleVisibilityChange() {
    this._tabHidden = document.hidden;
    if (this._tabHidden) {
      this.stop();
    } else if (!this._userPaused) {
      this.start();
    }
    if (this.onVisibilityChange) {
      this.onVisibilityChange(this._tabHidden);
    }
    this._notifyState();
  }

  _loop(timestamp) {
    if (this._destroyed || this._userPaused || this._tabHidden) {
      this._rafId = null;
      return;
    }

    const dt = this.performance.tick(timestamp);
    const motionScale = this.performance.motionScale;
    const budget = this.performance.getParticleBudget(this.renderer.width, this.renderer.height);

    this.lighting.update(dt, motionScale);
    this.environment.update(dt, motionScale, budget);
    this._updateSlot(this.extensionSlots.backEntities, dt);
    this._updateSlot(this.extensionSlots.primaryEntities, dt);
    this._updateSlot(this.extensionSlots.foregroundEffects, dt);

    this._renderFrame();

    if (this.onStats && this.performance.shouldUpdateStats(timestamp)) {
      if (this._lastFpsEmitted !== this.performance.fps) {
        this._lastFpsEmitted = this.performance.fps;
        this.onStats({
          fps: this.performance.fps,
          qualityTier: this.performance.qualityTier,
        });
      }
    }

    this._rafId = window.requestAnimationFrame(this._loop);
  }

  _renderFrame() {
    const ctx = this.renderer.ctx;
    const w = this.renderer.width;
    const h = this.renderer.height;
    const elapsed = this.performance.elapsed;
    const motionScale = this.performance.motionScale;
    const tier = this.performance.qualityTier;

    this.renderer.beginFrame();

    // 1. Deep ocean water column backdrop (cached offscreen + dynamic intensity wash).
    this.lighting.renderBackdrop(ctx, w, h);

    // 2. Soft volumetric surface light shafts.
    this.lighting.renderLightRays(ctx, w, h, elapsed, tier, motionScale);

    // 3. Layered ridges, geological outcrops, reef arch, seabed, kelp, corals, flora.
    this.environment.renderBackLayers(ctx, elapsed, motionScale);

    // 4. Future stage slot: distant marine silhouettes & jellyfish.
    this._renderSlot(this.extensionSlots.backEntities, ctx, elapsed);

    // 5. Shimmering caustic light ribbons across the seabed floor.
    this.lighting.renderCaustics(ctx, w, h, elapsed, motionScale, (x) =>
      this.environment.getSeabedY(x)
    );

    // 6. Soft bioluminescent coral aura blooms.
    this.lighting.renderBioluminescentGlows(ctx, this.environment.glowAnchors, elapsed, motionScale);

    // 7. Future stage slot: primary fish schools & interactive creatures.
    this._renderSlot(this.extensionSlots.primaryEntities, ctx, elapsed);

    // 8. Suspended marine snow, bioluminescent plankton motes, and micro-bubbles.
    this.environment.renderParticles(ctx, elapsed, motionScale);

    // 9. Future stage slot: foreground interactive effects & feeding particles.
    this._renderSlot(this.extensionSlots.foregroundEffects, ctx, elapsed);

    // 10. Rippled water surface meniscus overhead.
    this.lighting.renderSurfaceMeniscus(ctx, w, h, elapsed, motionScale);

    // 11. Subtle framing glass vignette.
    this.lighting.renderVignette(ctx, w, h);
  }

  _updateSlot(slot, dt) {
    for (let i = 0; i < slot.length; i++) {
      if (typeof slot[i].update === 'function') {
        slot[i].update(dt, this);
      }
    }
  }

  _renderSlot(slot, ctx, elapsed) {
    for (let i = 0; i < slot.length; i++) {
      if (typeof slot[i].render === 'function') {
        slot[i].render(ctx, elapsed, this);
      }
    }
  }

  dispose() {
    this._destroyed = true;
    this.stop();

    if (this._resizeTimer !== null) {
      window.clearTimeout(this._resizeTimer);
      this._resizeTimer = null;
    }

    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }

    document.removeEventListener('visibilitychange', this._handleVisibilityChange);
    window.removeEventListener('resize', this._handleWindowResize);

    this.performance.dispose();
    this.renderer.dispose();
  }
}
