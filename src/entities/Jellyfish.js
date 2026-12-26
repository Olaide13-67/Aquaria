/**
 * AQUARIA — Stage 2: Procedural Bioluminescent Jellyfish Entity
 * Translucent pulsing bell, inner glowing organ ribbons, undulating flowing
 * tentacles (pre-allocated point arrays), and buoyant drift physics.
 */

export class Jellyfish {
  /**
   * @param {object} config
   * @param {object} config.variant
   * @param {'back'|'primary'} config.layer
   * @param {number} config.x
   * @param {number} config.y
   * @param {number} config.radius
   * @param {number} config.depthFactor
   */
  constructor(config) {
    this.variant = config.variant;
    this.layer = config.layer;
    this.depthFactor = config.depthFactor;
    this.radius = config.radius * config.depthFactor;

    this.x = config.x;
    this.y = config.y;
    this.vx = (Math.random() - 0.5) * 8;
    this.vy = 0;

    // Asymmetric graceful pulse rhythm (quick squeeze, slow dreamy drift).
    this.pulsePhase = Math.random() * Math.PI * 2;
    this.pulseSpeed = 0.72 + Math.random() * 0.28;
    this.driftPhase = Math.random() * Math.PI * 2;
    this.preferredXRatio = 0.14 + Math.random() * 0.72;
    this.preferredYRatio = 0.18 + Math.random() * 0.42;
    this.wanderTimer = 5 + Math.random() * 6;

    // Trailing delicate tentacle metadata (pre-allocated segment storage).
    this.tentacleCount = config.layer === 'back' ? 5 : 7;
    this.tentacleSegs = 8;
    this.tentacles = [];
    for (let i = 0; i < this.tentacleCount; i++) {
      const spread = (i / Math.max(1, this.tentacleCount - 1)) - 0.5;
      this.tentacles.push({
        anchorRatio: spread * 1.44,
        length: this.radius * (2.3 + Math.abs(Math.cos(spread * 2.5)) * 1.15 + Math.random() * 0.65),
        phaseOffset: i * 0.85 + Math.random() * 0.6,
        thickness: i % 2 === 0 ? 1.15 : 0.75,
        ptsX: new Float32Array(this.tentacleSegs + 1),
        ptsY: new Float32Array(this.tentacleSegs + 1),
      });
    }

    this.baseAlpha = this.layer === 'back' ? 0.58 : 0.92;
    this.contract = 0; // 0 = relaxed wide bell, 1 = contracted narrow bell
    this.tilt = 0;
    this.tentacleClock = Math.random() * 10;
  }

  /**
   * Update jellyfish pulsing buoyancy and meandering horizontal drift.
   */
  update(dt, width, height, getSeabedY, currentStrength, motionScale) {
    const stepDt = dt * motionScale;

    this.pulsePhase += this.pulseSpeed * stepDt;
    this.driftPhase += 0.34 * stepDt;
    this.tentacleClock += stepDt;

    // Asymmetric contraction curve: crisp push phase, relaxed trailing recovery.
    const raw = (Math.sin(this.pulsePhase) + 1) * 0.5;
    this.contract = raw * raw * (3 - 2 * raw);
    const pulseSlope = Math.cos(this.pulsePhase);

    this.wanderTimer -= stepDt;
    if (this.wanderTimer <= 0) {
      this.preferredXRatio = 0.14 + Math.random() * 0.72;
      this.preferredYRatio = 0.18 + Math.random() * 0.44;
      this.wanderTimer = 6 + Math.random() * 7;
    }

    const floorY = getSeabedY(this.x);
    const minY = Math.max(58, height * 0.12);
    const maxY = Math.max(minY + 60, floorY - this.radius * 3.8);

    // Gentle upward impulse on bell contraction, lazy sinking glide on recovery.
    const thrust = pulseSlope > 0 ? -pulseSlope * 20 : -pulseSlope * 8;
    const targetY = Math.max(minY, Math.min(maxY, this.preferredYRatio * height));
    const buoyancyPull = (targetY - this.y) * 0.22;

    const targetX = this.preferredXRatio * width + Math.sin(this.driftPhase) * 28;
    const driftVx =
      (targetX - this.x) * 0.08 +
      currentStrength * 3.2 * this.depthFactor +
      Math.cos(this.driftPhase * 1.4) * 5;

    this.vx += (driftVx - this.vx) * Math.min(1, 0.9 * stepDt);
    this.vy += (thrust + buoyancyPull - this.vy) * Math.min(1, 2.2 * stepDt);

    this.x += this.vx * stepDt;
    this.y += this.vy * stepDt;

    // Keep safely clear of side edges, meniscus, and reef floor.
    const marginX = this.radius * 1.8;
    if (this.x < marginX) this.x = marginX;
    else if (this.x > width - marginX) this.x = width - marginX;
    if (this.y < minY) this.y = minY;
    else if (this.y > maxY) this.y = maxY;

    // Gentle fluid banking tilt into horizontal drift.
    const targetTilt = Math.max(-0.22, Math.min(0.22, this.vx * 0.012));
    this.tilt += (targetTilt - this.tilt) * Math.min(1, 2.4 * stepDt);
  }

  /**
   * Draw translucent bell, pulsing radial glow, inner organ filament, and trailing tentacles.
   */
  render(ctx, preset, elapsed, lightIntensity = 1) {
    const v = this.variant;
    const r = this.radius;
    const c = this.contract;
    const bellRx = r * (1.06 - c * 0.19);
    const bellRy = r * (0.76 + c * 0.16);
    const rimY = bellRy * 0.16;
    const iScale = Math.max(0.62, Math.min(1.42, lightIntensity));
    const bioStrength = (preset.id === 'biolume' ? 1.45 : preset.id === 'twilight' ? 1.15 : 0.9) * (0.68 + iScale * 0.34);

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.tilt);
    ctx.globalAlpha = Math.min(1, this.baseAlpha * (0.8 + Math.min(0.24, lightIntensity * 0.18)));

    // Soft bioluminescent aura bloom surrounding the bell.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const glowR = r * (1.95 + c * 0.25);
    const aura = ctx.createRadialGradient(0, -r * 0.1, r * 0.12, 0, -r * 0.1, glowR);
    aura.addColorStop(0, v.glow);
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = Math.min(1, 0.72 * bioStrength);
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -r * 0.1, glowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Flowing multi-segment trailing tentacles drawn behind bell rim.
    ctx.save();
    ctx.strokeStyle = v.tentacle;
    ctx.lineCap = 'round';
    for (let i = 0; i < this.tentacles.length; i++) {
      const t = this.tentacles[i];
      const segs = this.tentacleSegs;
      const segLen = t.length / segs;
      const startX = t.anchorRatio * bellRx * 0.72;
      const startY = rimY * 0.6;
      const ptsX = t.ptsX;
      const ptsY = t.ptsY;
      ptsX[0] = startX;
      ptsY[0] = startY;

      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        const sway =
          Math.sin(this.tentacleClock * 1.45 - u * 4.1 + t.phaseOffset + this.pulsePhase * 0.45) *
          (r * 0.28 * u) -
          this.vx * 0.55 * u;
        ptsX[s] = startX + sway;
        ptsY[s] = startY + s * segLen;
      }

      ctx.lineWidth = t.thickness * (this.layer === 'back' ? 0.85 : 1);
      ctx.globalAlpha = this.baseAlpha * Math.min(1, 0.75 * bioStrength);
      ctx.beginPath();
      ctx.moveTo(ptsX[0], ptsY[0]);
      for (let s = 1; s < segs; s++) {
        const mx = (ptsX[s] + ptsX[s + 1]) * 0.5;
        const my = (ptsY[s] + ptsY[s + 1]) * 0.5;
        ctx.quadraticCurveTo(ptsX[s], ptsY[s], mx, my);
      }
      ctx.lineTo(ptsX[segs], ptsY[segs]);
      ctx.stroke();
    }
    ctx.restore();

    // Inner ruffled oral arms beneath the umbrella.
    ctx.save();
    ctx.fillStyle = v.bellInner;
    ctx.globalAlpha = this.baseAlpha * 0.85;
    for (let k = -1; k <= 1; k++) {
      const sway = Math.sin(this.tentacleClock * 1.2 + k * 1.3 + this.pulsePhase) * r * 0.14;
      ctx.beginPath();
      ctx.moveTo(k * bellRx * 0.18, rimY * 0.2);
      ctx.quadraticCurveTo(k * bellRx * 0.28 + sway, r * 0.7, k * bellRx * 0.08 - sway * 0.6, r * 1.28);
      ctx.quadraticCurveTo(k * bellRx * 0.02, r * 0.65, k * bellRx * 0.12, rimY * 0.2);
      ctx.fill();
    }
    ctx.restore();

    // Main translucent outer bell dome.
    const bellGrad = ctx.createRadialGradient(
      -bellRx * 0.18,
      -bellRy * 0.48,
      r * 0.08,
      0,
      0,
      Math.max(bellRx, bellRy) * 1.15
    );
    bellGrad.addColorStop(0, v.bellRim);
    bellGrad.addColorStop(0.45, v.bellTop);
    bellGrad.addColorStop(1, v.bellInner);

    ctx.fillStyle = bellGrad;
    ctx.beginPath();
    ctx.moveTo(-bellRx, rimY);
    ctx.bezierCurveTo(-bellRx * 1.04, -bellRy * 1.18, bellRx * 1.04, -bellRy * 1.18, bellRx, rimY);
    // Scalloped translucent bell margin.
    ctx.quadraticCurveTo(bellRx * 0.52, rimY + r * 0.18, 0, rimY + r * 0.04);
    ctx.quadraticCurveTo(-bellRx * 0.52, rimY + r * 0.18, -bellRx, rimY);
    ctx.closePath();
    ctx.fill();

    // Inner glowing bioluminescent horseshoe gonad/organ accent.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = v.organ;
    ctx.lineWidth = Math.max(1.2, r * 0.12);
    ctx.lineCap = 'round';
    ctx.globalAlpha = Math.min(1, (0.45 + c * 0.35) * bioStrength * this.baseAlpha);
    ctx.beginPath();
    ctx.arc(0, -bellRy * 0.22, bellRx * 0.36, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();

    // Delicate bell rim edge highlight.
    ctx.strokeStyle = v.bellRim;
    ctx.lineWidth = 1.15;
    ctx.globalAlpha = Math.min(1, 0.72 * bioStrength * this.baseAlpha);
    ctx.beginPath();
    ctx.moveTo(-bellRx, rimY);
    ctx.bezierCurveTo(-bellRx * 1.04, -bellRy * 1.18, bellRx * 1.04, -bellRy * 1.18, bellRx, rimY);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }
}
