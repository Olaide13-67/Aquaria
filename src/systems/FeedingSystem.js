/**
 * AQUARIA — Stage 3: Feeding & Ecosystem Response System
 * Manages pre-allocated pools of food particles and delicate release/consume
 * ripples, coordinates lightweight distance-based fish detection with exclusive
 * claiming (no double-consumption), and respects pause/resume & lighting modes.
 */

import { Food } from '../entities/Food.js';

export const MAX_FOOD_PARTICLES = 28;
const MAX_RIPPLES = 10;
const FOOD_PER_DROP = 3;
const MAX_PURSUING_FISH = 6; // Prevents the entire tank rushing a single crumb.

export class FeedingSystem {
  /**
   * @param {import('./FishSystem.js').FishSystem} fishSystem
   */
  constructor(fishSystem) {
    this.fishSystem = fishSystem;
    this._nextFoodId = 1;

    // Pre-allocated fixed object pools (zero unbounded allocations).
    this.foodPool = Array.from({ length: MAX_FOOD_PARTICLES }, () => new Food());
    this.ripples = Array.from({ length: MAX_RIPPLES }, () => ({
      active: false,
      x: 0,
      y: 0,
      age: 0,
      duration: 0.9,
      maxRadius: 28,
      type: 'drop', // 'drop' | 'eat'
    }));

    this.totalConsumed = 0;
  }

  /**
   * Count currently active food particles.
   */
  get activeFoodCount() {
    let count = 0;
    for (let i = 0; i < this.foodPool.length; i++) {
      if (this.foodPool[i].active) count++;
    }
    return count;
  }

  /**
   * Release a small cluster of food crumbs at canvas coordinates (x, y).
   * Returns number of particles actually spawned (respects MAX_FOOD_PARTICLES).
   */
  dropFood(x, y, width, height, getSeabedY) {
    const floorY = getSeabedY(x) - 10;
    const cx = Math.max(18, Math.min(width - 18, x));
    const cy = Math.max(24, Math.min(floorY, y));

    let spawned = 0;
    for (let p = 0; p < FOOD_PER_DROP; p++) {
      const slot = this._acquireFoodSlot();
      if (!slot) break;

      const spreadAngle = (Math.PI * 2 * p) / FOOD_PER_DROP + Math.random() * 0.6;
      const spreadDist = p === 0 ? 2 : 7 + Math.random() * 8;
      const px = Math.max(14, Math.min(width - 14, cx + Math.cos(spreadAngle) * spreadDist));
      const py = Math.max(22, Math.min(getSeabedY(px) - 8, cy + Math.sin(spreadAngle) * (spreadDist * 0.55)));
      const vx = Math.cos(spreadAngle) * (8 + Math.random() * 10);
      const vy = -4 + Math.random() * 10;

      slot.spawn(this._nextFoodId++, px, py, vx, vy);
      spawned++;
    }

    if (spawned > 0) {
      this._spawnRipple(cx, cy, 'drop');
    }

    return spawned;
  }

  _acquireFoodSlot() {
    for (let i = 0; i < this.foodPool.length; i++) {
      if (!this.foodPool[i].active) return this.foodPool[i];
    }
    return null;
  }

  _spawnRipple(x, y, type) {
    let slot = null;
    let oldest = this.ripples[0];
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) {
        slot = r;
        break;
      }
      if (r.age > oldest.age) oldest = r;
    }
    const target = slot || oldest;
    target.active = true;
    target.x = x;
    target.y = y;
    target.age = 0;
    target.duration = type === 'eat' ? 0.55 : 0.95;
    target.maxRadius = type === 'eat' ? 18 : 34;
    target.type = type;
  }

  /**
   * Advance food drift, ripples, lightweight detection, pursuit assignment,
   * and exclusive single-fish consumption once per central animation frame.
   */
  update(dt, aquarium) {
    const w = aquarium.renderer.width;
    const h = aquarium.renderer.height;
    const getSeabedY = (x) => aquarium.environment.getSeabedY(x);
    const currentStrength = aquarium.environment.currentStrength;
    const motionScale = aquarium.performance.motionScale;

    // 1. Update active food particles.
    let activeCount = 0;
    for (let i = 0; i < this.foodPool.length; i++) {
      const f = this.foodPool[i];
      if (!f.active) continue;
      f.update(dt, w, h, getSeabedY, currentStrength, motionScale);
      if (f.active) activeCount++;
    }

    // 2. Update release/consumption ripples.
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      r.age += dt * motionScale;
      if (r.age >= r.duration) {
        r.active = false;
      }
    }

    // 3. Validate existing claims & process consumption.
    const allFish = this.fishSystem.fish;
    let pursuingCount = 0;

    for (let i = 0; i < allFish.length; i++) {
      const fish = allFish[i];
      const food = fish.targetFood;
      if (!food) continue;

      if (!food.active || food.claimedBy !== fish) {
        fish.clearFoodTarget();
        continue;
      }

      const eatDist = Math.max(14, fish.effectiveSize * 0.72);
      const dx = food.x - fish.x;
      const dy = food.y - fish.y;
      if (dx * dx + dy * dy <= eatDist * eatDist) {
        // Exclusive single-winner consumption.
        this._spawnRipple(food.x, food.y, 'eat');
        food.deactivate();
        fish.clearFoodTarget();
        this.totalConsumed++;
        continue;
      }

      pursuingCount++;
    }

    // 4. Assign unclaimed nearby food to roaming fish (selective, natural response).
    if (activeCount === 0 || pursuingCount >= MAX_PURSUING_FISH) return;

    for (let i = 0; i < allFish.length && pursuingCount < MAX_PURSUING_FISH; i++) {
      const fish = allFish[i];
      if (fish.targetFood) continue;

      // Keep distant background manta focused on pelagic cruising unless food passes very close.
      const baseRange = fish.species.detectionRange || 175;
      const range = fish.layer === 'back' ? baseRange * 0.72 : baseRange;
      const rangeSq = range * range;

      let bestFood = null;
      let bestDistSq = rangeSq;

      for (let j = 0; j < this.foodPool.length; j++) {
        const f = this.foodPool[j];
        if (!f.active || f.claimedBy !== null) continue;

        const dx = f.x - fish.x;
        const dy = f.y - fish.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestFood = f;
        }
      }

      if (bestFood) {
        bestFood.claimedBy = fish;
        fish.setFoodTarget(bestFood);
        pursuingCount++;
      }
    }
  }

  /**
   * Render delicate release/consumption ripples and active food crumbs.
   */
  render(ctx, elapsed, aquarium) {
    const preset = aquarium.lighting.preset;

    // 1. Ripples.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      const u = Math.min(1, r.age / r.duration);
      const eased = 1 - Math.pow(1 - u, 3);
      const radius = 3 + eased * r.maxRadius;
      const alpha = (1 - u) * (r.type === 'eat' ? 0.56 : 0.42);

      ctx.strokeStyle =
        r.type === 'eat'
          ? `rgba(248, 220, 148, ${alpha})`
          : `rgba(88, 232, 250, ${alpha})`;
      ctx.lineWidth = r.type === 'eat' ? 1.4 : 1.2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (r.type === 'drop' && u < 0.72) {
        ctx.strokeStyle = `rgba(245, 216, 150, ${alpha * 0.55})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius * 0.52, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 2. Food particles.
    for (let i = 0; i < this.foodPool.length; i++) {
      const f = this.foodPool[i];
      if (f.active) {
        f.render(ctx, preset);
      }
    }
  }

  /**
   * Clear all active food and reset fish targets cleanly (utility for testing/reset).
   */
  clear() {
    for (let i = 0; i < this.foodPool.length; i++) {
      if (this.foodPool[i].active) {
        this.foodPool[i].deactivate();
      }
    }
    for (let i = 0; i < this.ripples.length; i++) {
      this.ripples[i].active = false;
    }
  }
}
