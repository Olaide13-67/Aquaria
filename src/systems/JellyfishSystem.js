/**
 * AQUARIA — Stage 2: Jellyfish Ambient System
 * Coordinates translucent pulsing deep-ocean jellyfish across back and primary
 * depth layers inside the single central requestAnimationFrame loop.
 */

import { Jellyfish } from '../entities/Jellyfish.js';
import { JELLYFISH_VARIANTS } from '../entities/species.js';

export class JellyfishSystem {
  /**
   * @param {import('../engine/Aquarium.js').Aquarium} aquarium
   */
  constructor(aquarium) {
    this.jellies = [];
    this.backJellies = [];
    this.primaryJellies = [];
    this._lastWidth = 0;
    this._lastHeight = 0;

    this._initPopulation(aquarium);
  }

  _initPopulation(aquarium) {
    const w = aquarium.renderer.width || 1280;
    const h = aquarium.renderer.height || 720;
    const isCompact = w < 768;

    const specs = isCompact
      ? [
          { variantIdx: 1, layer: 'back', nx: 0.72, ny: 0.25, radius: 22, depth: 0.68 },
          { variantIdx: 0, layer: 'primary', nx: 0.28, ny: 0.34, radius: 26, depth: 0.94 },
          { variantIdx: 2, layer: 'primary', nx: 0.62, ny: 0.44, radius: 20, depth: 0.85 },
        ]
      : [
          { variantIdx: 1, layer: 'back', nx: 0.68, ny: 0.24, radius: 26, depth: 0.68 },
          { variantIdx: 0, layer: 'primary', nx: 0.26, ny: 0.32, radius: 29, depth: 1.0 },
          { variantIdx: 2, layer: 'primary', nx: 0.78, ny: 0.38, radius: 22, depth: 0.88 },
          { variantIdx: 0, layer: 'back', nx: 0.44, ny: 0.2, radius: 18, depth: 0.62 },
        ];

    this.jellies = [];
    this.backJellies = [];
    this.primaryJellies = [];

    for (const s of specs) {
      const entity = new Jellyfish({
        variant: JELLYFISH_VARIANTS[s.variantIdx],
        layer: s.layer,
        x: s.nx * w,
        y: s.ny * h,
        radius: s.radius,
        depthFactor: s.depth,
      });

      this.jellies.push(entity);
      if (s.layer === 'back') this.backJellies.push(entity);
      else this.primaryJellies.push(entity);
    }

    this._lastWidth = w;
    this._lastHeight = h;
  }

  _handleResizeIfNeeded(width, height) {
    if (width <= 0 || height <= 0) return;
    if (width === this._lastWidth && height === this._lastHeight) return;

    const sx = width / Math.max(1, this._lastWidth);
    const sy = height / Math.max(1, this._lastHeight);

    for (let i = 0; i < this.jellies.length; i++) {
      const j = this.jellies[i];
      j.x = Math.max(j.radius * 1.6, Math.min(width - j.radius * 1.6, j.x * sx));
      j.y = Math.max(58, Math.min(height * 0.62, j.y * sy));
    }

    this._lastWidth = width;
    this._lastHeight = height;
  }

  update(dt, aquarium) {
    const w = aquarium.renderer.width;
    const h = aquarium.renderer.height;
    this._handleResizeIfNeeded(w, h);

    const getSeabedY = (x) => aquarium.environment.getSeabedY(x);
    const currentStrength = aquarium.environment.currentStrength;
    const motionScale = aquarium.performance.motionScale;

    for (let i = 0; i < this.jellies.length; i++) {
      this.jellies[i].update(dt, w, h, getSeabedY, currentStrength, motionScale);
    }
  }

  renderLayer(ctx, layer, elapsed, aquarium) {
    const w = aquarium.renderer.width;
    const h = aquarium.renderer.height;
    this._handleResizeIfNeeded(w, h);

    const preset = aquarium.lighting.preset;
    const lightIntensity = aquarium.lighting.intensity;
    const list = layer === 'back' ? this.backJellies : this.primaryJellies;
    for (let i = 0; i < list.length; i++) {
      list[i].render(ctx, preset, elapsed, lightIntensity);
    }
  }

  get counts() {
    return {
      total: this.jellies.length,
      back: this.backJellies.length,
      primary: this.primaryJellies.length,
    };
  }
}
