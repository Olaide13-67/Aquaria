/**
 * AQUARIA — Stage 2: Fish Population & Simulation System
 * Spawns a curated, balanced community across all six Deep Ocean species,
 * updates independent swimming within the single central rAF loop, and renders
 * separate background and primary depth layers.
 */

import { Fish } from '../entities/Fish.js';
import { FISH_SPECIES } from '../entities/species.js';

export class FishSystem {
  /**
   * @param {import('../engine/Aquarium.js').Aquarium} aquarium
   */
  constructor(aquarium) {
    this.fish = [];
    this.backFish = [];
    this.primaryFish = [];
    this._initialized = false;
    this._lastWidth = 0;
    this._lastHeight = 0;

    this._initPopulation(aquarium);
  }

  _initPopulation(aquarium) {
    const w = aquarium.renderer.width || 1280;
    const h = aquarium.renderer.height || 720;
    const isCompact = w < 768;

    /** @type {Array<{ speciesId: string, layer: 'back'|'primary', depthFactor: number }>} */
    const roster = isCompact
      ? [
          { speciesId: 'manta', layer: 'back', depthFactor: 0.68 },
          { speciesId: 'chromis', layer: 'back', depthFactor: 0.64 },
          { speciesId: 'chromis', layer: 'primary', depthFactor: 0.92 },
          { speciesId: 'tang', layer: 'primary', depthFactor: 0.94 },
          { speciesId: 'cardinal', layer: 'back', depthFactor: 0.68 },
          { speciesId: 'cardinal', layer: 'primary', depthFactor: 0.92 },
          { speciesId: 'angelfish', layer: 'primary', depthFactor: 0.88 },
          { speciesId: 'anthias', layer: 'primary', depthFactor: 0.94 },
          { speciesId: 'anthias', layer: 'back', depthFactor: 0.62 },
        ]
      : [
          // Background layer (smaller, softer atmospheric depth; manta first so low quality preserves it).
          { speciesId: 'manta', layer: 'back', depthFactor: 0.78 },
          { speciesId: 'chromis', layer: 'back', depthFactor: 0.62 },
          { speciesId: 'tang', layer: 'back', depthFactor: 0.64 },
          { speciesId: 'cardinal', layer: 'back', depthFactor: 0.66 },
          { speciesId: 'chromis', layer: 'back', depthFactor: 0.56 },
          { speciesId: 'anthias', layer: 'back', depthFactor: 0.6 },

          // Primary mid/foreground layer (larger, crisp detail).
          { speciesId: 'chromis', layer: 'primary', depthFactor: 1.0 },
          { speciesId: 'chromis', layer: 'primary', depthFactor: 0.9 },
          { speciesId: 'tang', layer: 'primary', depthFactor: 1.02 },
          { speciesId: 'tang', layer: 'primary', depthFactor: 0.86 },
          { speciesId: 'cardinal', layer: 'primary', depthFactor: 1.04 },
          { speciesId: 'cardinal', layer: 'primary', depthFactor: 0.9 },
          { speciesId: 'angelfish', layer: 'primary', depthFactor: 1.04 },
          { speciesId: 'angelfish', layer: 'primary', depthFactor: 0.88 },
          { speciesId: 'anthias', layer: 'primary', depthFactor: 1.0 },
          { speciesId: 'anthias', layer: 'primary', depthFactor: 0.86 },
        ];

    this.fish = [];
    this.backFish = [];
    this.primaryFish = [];

    const nameCounters = {};
    roster.forEach((entry, idx) => {
      const species = FISH_SPECIES[entry.speciesId];
      const [minSize, maxSize] = species.sizeRange;
      const size = minSize + Math.random() * (maxSize - minSize);
      const [minD, maxD] = species.depthBand;

      const countIdx = nameCounters[entry.speciesId] || 0;
      nameCounters[entry.speciesId] = countIdx + 1;
      const pool = species.namePool || [species.name];
      const individualName = pool[countIdx % pool.length];

      // Distribute starting positions horizontally across tank for immediate balance.
      const baseNx = ((idx + 0.5) / roster.length) * 0.82 + 0.09;
      const x = Math.max(40, Math.min(w - 40, baseNx * w + (Math.random() - 0.5) * 90));
      const y = (minD + Math.random() * (maxD - minD)) * h;
      const facing = idx % 2 === 0 ? 1 : -1;

      const entity = new Fish({
        id: `${entry.speciesId}-${countIdx + 1}`,
        name: individualName,
        species,
        layer: entry.layer,
        x,
        y,
        size,
        facing,
        depthFactor: entry.depthFactor,
        seed: idx * 7.13 + Math.random() * 10,
      });

      this.fish.push(entity);
      if (entry.layer === 'back') this.backFish.push(entity);
      else this.primaryFish.push(entity);
    });

    this._lastWidth = w;
    this._lastHeight = h;
    this._initialized = true;
  }

  /**
   * Proportionally adjust fish positions when viewport resizes to prevent crowding.
   */
  _handleResizeIfNeeded(width, height) {
    if (!this._initialized || width <= 0 || height <= 0) return;
    if (width === this._lastWidth && height === this._lastHeight) return;

    const sx = width / Math.max(1, this._lastWidth);
    const sy = height / Math.max(1, this._lastHeight);

    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i];
      f.x = Math.max(24, Math.min(width - 24, f.x * sx));
      f.y = Math.max(36, Math.min(height * 0.82, f.y * sy));
    }

    this._lastWidth = width;
    this._lastHeight = height;
  }

  /**
   * Update all fish once per animation frame inside the central loop.
   */
  update(dt, aquarium) {
    const w = aquarium.renderer.width;
    const h = aquarium.renderer.height;
    this._handleResizeIfNeeded(w, h);

    const getSeabedY = (x) => aquarium.environment.getSeabedY(x);
    const currentStrength = aquarium.environment.currentStrength;
    const motionScale = aquarium.performance.motionScale;

    for (let i = 0; i < this.fish.length; i++) {
      this.fish[i].update(dt, w, h, this.fish, getSeabedY, currentStrength, motionScale);
    }
  }

  /**
   * Render fish belonging to the specified depth layer, with optional selection halo.
   */
  renderLayer(ctx, layer, elapsed, aquarium, selectedFish = null) {
    const w = aquarium.renderer.width;
    const h = aquarium.renderer.height;
    this._handleResizeIfNeeded(w, h);

    const preset = aquarium.lighting.preset;
    const lightIntensity = aquarium.lighting.intensity;
    const list = layer === 'back' ? this.backFish : this.primaryFish;

    // On low adaptive quality tier, trim distant extra fish smoothly without mutating pools.
    const count =
      layer === 'back' && aquarium.performance.qualityTier === 'low'
        ? Math.max(2, list.length - 2)
        : list.length;

    for (let i = 0; i < count; i++) {
      const fish = list[i];
      if (selectedFish && fish === selectedFish) {
        fish.renderSelection(ctx, preset, elapsed);
      }
      fish.render(ctx, preset, elapsed, lightIntensity);
    }
  }

  get counts() {
    return {
      total: this.fish.length,
      back: this.backFish.length,
      primary: this.primaryFish.length,
      species: Object.keys(FISH_SPECIES).length,
    };
  }
}
