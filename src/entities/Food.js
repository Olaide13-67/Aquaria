/**
 * AQUARIA — Stage 3: Pooled Food Particle Entity
 * Lightweight drifting marine food crumb designed for object pooling and
 * zero per-frame garbage collection. Harmonizes with Deep, Twilight, and
 * Biolume modes using subtle warm-amber and pearlescent cyan micro-halos.
 */

export class Food {
  constructor() {
    this.active = false;
    this.id = 0;
    this.x = 0;
    this.y = 0;
    this.vx = 0;
    this.vy = 0;
    this.size = 2.6;
    this.age = 0;
    this.maxAge = 18;
    this.phase = 0;
    this.wobbleFreq = 1.6;
    this.wobbleAmp = 8;
    this.settled = false;
    /** @type {import('./Fish.js').Fish | null} */
    this.claimedBy = null;
  }

  /**
   * Initialize or recycle this food particle in place.
   */
  spawn(id, x, y, vx, vy) {
    this.active = true;
    this.id = id;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.size = 2.2 + Math.random() * 1.4;
    this.age = 0;
    this.maxAge = 16 + Math.random() * 6;
    this.phase = Math.random() * Math.PI * 2;
    this.wobbleFreq = 1.3 + Math.random() * 0.9;
    this.wobbleAmp = 6 + Math.random() * 7;
    this.settled = false;
    this.claimedBy = null;
  }

  /**
   * Deactivate and release any claiming fish reference.
   */
  deactivate() {
    if (this.claimedBy && this.claimedBy.targetFood === this) {
      this.claimedBy.clearFoodTarget();
    }
    this.claimedBy = null;
    this.active = false;
  }

  /**
   * Advance natural sinking, wobble, current drift, and lifetime expiration.
   */
  update(dt, width, height, getSeabedY, currentStrength, motionScale) {
    if (!this.active) return;

    const stepDt = dt * motionScale;
    this.age += stepDt;
    if (this.age >= this.maxAge) {
      this.deactivate();
      return;
    }

    this.phase += this.wobbleFreq * stepDt;
    const floorY = getSeabedY(this.x) - 4;

    if (!this.settled) {
      // Ease initial toss velocity smoothly into gentle pelagic sinking.
      this.vx += (currentStrength * 5.2 - this.vx) * Math.min(1, 1.8 * stepDt);
      this.vy += (13.5 - this.vy) * Math.min(1, 2.2 * stepDt);
      this.x += (this.vx + Math.sin(this.phase) * this.wobbleAmp) * stepDt;
      this.y += this.vy * stepDt;

      if (this.y >= floorY) {
        this.y = floorY;
        this.vx *= 0.2;
        this.vy = 0;
        this.settled = true;
      }
    } else {
      // Gently cling to sand with tiny residual current shimmer.
      this.y = floorY;
      this.x += currentStrength * 0.8 * Math.sin(this.phase * 0.4) * stepDt;
    }

    // Keep safely inside aquarium walls.
    if (this.x < 12) this.x = 12;
    else if (this.x > width - 12) this.x = width - 12;
    if (this.y < 18) this.y = 18;
    else if (this.y > height - 6) this.y = height - 6;
  }

  /**
   * Render food crumb as a soft, warm bioluminescent pellet legible in all lighting modes.
   */
  render(ctx, preset) {
    if (!this.active) return;

    const lifeRemaining = this.maxAge - this.age;
    const fadeIn = Math.min(1, this.age / 0.22);
    const fadeOut = lifeRemaining < 2.8 ? Math.max(0, lifeRemaining / 2.8) : 1;
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.02) return;

    const glowBoost = preset.id === 'biolume' ? 1.3 : preset.id === 'twilight' ? 1.08 : 0.92;
    const pulse = 0.86 + 0.14 * Math.sin(this.phase * 2.1);

    ctx.save();
    ctx.globalAlpha = alpha;

    // Soft outer halo for clear readability against deep navy water.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = preset.id === 'biolume' ? 'rgba(130, 240, 255, 0.34)' : 'rgba(248, 212, 134, 0.32)';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.size * 2.8 * pulse * glowBoost, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Crisp warm golden-cream core flake.
    ctx.fillStyle = '#f5d896';
    ctx.beginPath();
    ctx.ellipse(
      this.x,
      this.y,
      this.size * 1.12,
      this.size * 0.82,
      Math.sin(this.phase) * 0.5,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Subtle specular glint.
    ctx.fillStyle = 'rgba(255, 252, 240, 0.85)';
    ctx.beginPath();
    ctx.arc(this.x - this.size * 0.28, this.y - this.size * 0.24, Math.max(0.55, this.size * 0.3), 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
