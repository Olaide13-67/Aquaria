/**
 * AQUARIA — Stage 2: Procedural Fish Entity
 * Autonomous deep-ocean swimmer with independent wandering kinematics,
 * smooth acceleration/deceleration, soft boundary & seabed steering,
 * lightweight neighbor separation, smooth horizontal foreshortening on turns,
 * and species-specific Canvas 2D rendering.
 */

export class Fish {
  /**
   * @param {object} config
   * @param {object} config.species
   * @param {'back'|'primary'} config.layer
   * @param {number} config.x
   * @param {number} config.y
   * @param {number} config.size
   * @param {number} config.facing -1 or 1
   * @param {number} config.depthFactor 0.45 (far) to 1.08 (near)
   * @param {number} config.seed
   */
  constructor(config) {
    this.species = config.species;
    this.layer = config.layer;
    this.depthFactor = config.depthFactor;
    this.size = config.size * config.depthFactor;

    // Position and velocity vectors.
    this.x = config.x;
    this.y = config.y;
    this.dirX = config.facing >= 0 ? 1 : -1;
    this.targetDirX = this.dirX;
    this.visualFacing = this.dirX; // Smoothly eases between -1 and 1 when turning.

    const [minSpd, maxSpd] = config.species.speedRange;
    this.baseSpeed = (minSpd + Math.random() * (maxSpd - minSpd)) * (0.76 + 0.24 * this.depthFactor);
    this.speed = this.baseSpeed * (0.7 + Math.random() * 0.4);
    this.targetSpeed = this.baseSpeed;
    this.vx = this.dirX * this.speed;
    this.vy = 0;
    this.pitch = 0;

    // Independent behavioral rhythm timers.
    this.id = config.id || `fish-${config.seed}`;
    this.name = config.name || config.species.name;
    this.seed = config.seed;
    this.phase = Math.random() * Math.PI * 2;
    this.tailPhase = Math.random() * Math.PI * 2;
    this.preferredYRatio =
      config.species.depthBand[0] +
      Math.random() * (config.species.depthBand[1] - config.species.depthBand[0]);
    this.targetYRatio = this.preferredYRatio;
    this.wanderTimer = 2.2 + Math.random() * 5.2;
    this.burstTimer = 1.5 + Math.random() * 4.5;
    this.gliding = false;

    // Stage 3: Food pursuit state.
    /** @type {import('./Food.js').Food | null} */
    this.targetFood = null;
    this.feedingState = 'roam';

    // Subtle individual hue/brightness variation so species members feel unique.
    this.shadeAlpha = this.layer === 'back' ? 0.56 + Math.random() * 0.16 : 0.9 + Math.random() * 0.1;
    this.sizeJitter = 0.92 + Math.random() * 0.16;
    this.effectiveSize = this.size * this.sizeJitter;
  }

  /**
   * Assign a food target for smooth pursuit.
   */
  setFoodTarget(food) {
    this.targetFood = food;
    this.feedingState = food ? 'pursue' : 'roam';
  }

  /**
   * Clear any food target and ease smoothly back into normal swimming.
   */
  clearFoodTarget() {
    this.targetFood = null;
    this.feedingState = 'roam';
    this.targetSpeed = this.baseSpeed;
  }

  /**
   * Generous elliptical hit-test aligned to the fish's silhouette and size
   * so clicking or tapping feels reliable on both desktop and mobile.
   */
  hitTest(px, py) {
    const aspect = this.species.hitAspect || { rx: 1.2, ry: 0.75 };
    const hitRx = Math.max(24, this.effectiveSize * aspect.rx * 1.18);
    const hitRy = Math.max(22, this.effectiveSize * aspect.ry * 1.25);
    const dx = (px - this.x) / hitRx;
    const dy = (py - this.y) / hitRy;
    return dx * dx + dy * dy <= 1;
  }

  /**
   * Render a subtle translucent cyan selection halo around the selected fish.
   */
  renderSelection(ctx, preset, elapsed) {
    const aspect = this.species.hitAspect || { rx: 1.2, ry: 0.75 };
    const s = this.effectiveSize;
    const rx = Math.max(20, s * aspect.rx * 1.24);
    const ry = Math.max(16, s * aspect.ry * 1.28);
    const pulse = 0.84 + 0.16 * Math.sin(elapsed * 3.1);
    const ringColor = preset.id === 'twilight' ? '124, 214, 255' : '56, 232, 255';

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.pitch * 0.6);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const glowR = Math.max(rx, ry) * 1.38;
    const glow = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, glowR);
    glow.addColorStop(0, `rgba(${ringColor}, ${0.22 * pulse})`);
    glow.addColorStop(1, `rgba(${ringColor}, 0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, glowR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = `rgba(${ringColor}, ${0.72 * pulse})`;
    ctx.lineWidth = 1.45;
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -elapsed * 14;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Update swimming kinematics using clamped delta time. Zero object allocation.
   */
  update(dt, width, height, neighbors, getSeabedY, currentStrength, motionScale) {
    const sp = this.species;
    const tScale = motionScale;
    const stepDt = dt * tScale;

    this.phase += stepDt;

    // Validate active food target (prevent getting stuck on expired/consumed food).
    const food = this.targetFood;
    const pursuing = Boolean(food && food.active);
    if (food && !food.active) {
      this.clearFoodTarget();
    }

    const floorY = getSeabedY(this.x);
    const minY = Math.max(44, height * 0.09);
    const maxY = Math.max(minY + 40, floorY - Math.max(24, this.effectiveSize * 0.9));

    let steerY = 0;

    if (pursuing) {
      const fdx = food.x - this.x;
      const fdy = food.y - this.y;
      const dist = Math.hypot(fdx, fdy);

      // Smoothly turn horizontally towards the food (avoid snapping when directly aligned).
      if (Math.abs(fdx) > 8) {
        this.targetDirX = fdx >= 0 ? 1 : -1;
      }

      // Gentle speed boost scaled by species preference, easing off when very close.
      const boost = sp.pursuitBoost || 1.3;
      const approachScale = dist < 44 ? 0.85 : 1;
      this.targetSpeed = this.baseSpeed * boost * approachScale;

      steerY = Math.max(-42, Math.min(42, fdy * 2.1));
    } else {
      // Occasional independent changes in target speed, burst/glide cadence, and depth.
      this.burstTimer -= stepDt;
      if (this.burstTimer <= 0) {
        if (sp.swimStyle === 'dart' || sp.swimStyle === 'hover') {
          this.gliding = !this.gliding;
          this.targetSpeed = this.gliding
            ? this.baseSpeed * (sp.swimStyle === 'hover' ? 0.36 : 0.55)
            : this.baseSpeed * (1.12 + Math.random() * 0.34);
          this.burstTimer = this.gliding ? 1.4 + Math.random() * 2.4 : 1.0 + Math.random() * 2.0;
        } else {
          this.targetSpeed = this.baseSpeed * (0.78 + Math.random() * 0.44);
          this.burstTimer = 2.5 + Math.random() * 4.5;
        }
      }

      this.wanderTimer -= stepDt;
      if (this.wanderTimer <= 0) {
        const [minD, maxD] = sp.depthBand;
        this.targetYRatio = minD + Math.random() * (maxD - minD);
        // Small chance to gracefully reverse horizontal cruise direction mid-tank.
        if (Math.random() < (sp.swimStyle === 'soar' ? 0.08 : 0.18)) {
          this.targetDirX = -this.targetDirX;
        }
        this.wanderTimer = 3.2 + Math.random() * 6.5;
      }

      // Soft horizontal boundary turning (keeps fish gracefully inside tank walls).
      const padX = Math.max(48, this.effectiveSize * 2.1);
      if (this.x < padX) {
        this.targetDirX = 1;
      } else if (this.x > width - padX) {
        this.targetDirX = -1;
      }

      const desiredY =
        Math.max(minY, Math.min(maxY, this.targetYRatio * height)) +
        Math.sin(this.phase * sp.bobFreq) * sp.bobAmp;

      steerY = (desiredY - this.y) * 0.65;
    }

    // Gentle wall & seabed avoidance cushions.
    if (this.y < minY + 18) steerY += (minY + 18 - this.y) * 2.4;
    if (this.y > maxY - 12) steerY -= (this.y - (maxY - 12)) * 2.6;

    // Lightweight local separation (squared distance check, zero allocations).
    const sepR = sp.separationRadius * this.depthFactor;
    const sepRSq = sepR * sepR;
    let sepX = 0;
    let sepY = 0;
    for (let i = 0; i < neighbors.length; i++) {
      const other = neighbors[i];
      if (other === this || other.layer !== this.layer) continue;
      const dx = this.x - other.x;
      const dy = this.y - other.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > 0.01 && dSq < sepRSq) {
        const inv = (1 - Math.sqrt(dSq) / sepR) / Math.max(1, Math.sqrt(dSq));
        sepX += dx * inv;
        sepY += dy * inv;
      }
    }

    // Gently blend horizontal direction and speed.
    this.speed += (this.targetSpeed - this.speed) * Math.min(1, sp.accel * 0.055 * stepDt);

    const driftBonus = currentStrength * 3.8 * this.depthFactor;
    const desiredVx =
      this.targetDirX * this.speed +
      sepX * (pursuing ? 14 : 26) +
      driftBonus * (this.targetDirX > 0 ? 0.55 : -0.2);

    const effectiveTurnRate = pursuing ? sp.turnRate * 1.45 : sp.turnRate;
    this.vx += (desiredVx - this.vx) * Math.min(1, effectiveTurnRate * stepDt);
    this.vy += (steerY + sepY * (pursuing ? 12 : 22) - this.vy) * Math.min(1, effectiveTurnRate * 1.15 * stepDt);

    // Clamp extreme velocities for guaranteed stability.
    const maxVy = sp.swimStyle === 'soar' ? 24 : pursuing ? 48 : 38;
    if (this.vy > maxVy) this.vy = maxVy;
    else if (this.vy < -maxVy) this.vy = -maxVy;

    this.x += this.vx * stepDt;
    this.y += this.vy * stepDt;

    // Gentle safety clamp if viewport shrunk rapidly.
    if (this.x < 10) this.x = 10;
    else if (this.x > width - 10) this.x = width - 10;
    if (this.y < 24) this.y = 24;
    else if (this.y > floorY - 10) this.y = floorY - 10;

    // Smooth visual horizontal foreshortening when turning through center.
    const desiredFacing = this.vx >= 0 ? 1 : -1;
    this.visualFacing += (desiredFacing - this.visualFacing) * Math.min(1, 3.6 * stepDt);
    if (Math.abs(this.visualFacing) < 0.08) {
      this.visualFacing = desiredFacing * 0.08;
    }

    // Gentle swim pitch following vertical climb/descent.
    const horizSpeed = Math.max(12, Math.abs(this.vx));
    const targetPitch = Math.max(-0.32, Math.min(0.32, Math.atan2(this.vy, horizSpeed) * 0.65));
    this.pitch += (targetPitch - this.pitch) * Math.min(1, 4.2 * stepDt);

    // Tail beat frequency scales smoothly with swimming velocity.
    const speedRatio = Math.max(0.45, Math.min(1.65, Math.abs(this.vx) / Math.max(1, this.baseSpeed)));
    this.tailPhase += sp.tailFreqBase * speedRatio * stepDt;
  }

  /**
   * Draw the fish procedurally with species silhouette, articulated tail/fins,
   * atmospheric depth tinting, and subtle Biolume mode accent glow.
   */
  render(ctx, preset, elapsed, lightIntensity = 1) {
    const s = this.effectiveSize;
    const c = this.species.colors;
    const iScale = Math.max(0.65, Math.min(1.4, lightIntensity));
    const bioBoost = (preset.id === 'biolume' ? 1.35 : preset.id === 'twilight' ? 1.1 : 0.85) * (0.72 + iScale * 0.28);
    const depthDim = this.layer === 'back' ? 0.62 : 1;
    const visibility = Math.max(0.76, Math.min(1.06, 0.72 + lightIntensity * 0.28));

    // Horizontal foreshortening scale keeps turn transitions graceful.
    const scaleX = this.visualFacing;
    const wag = Math.sin(this.tailPhase);
    const finBeat = Math.sin(this.tailPhase * 0.72 + 0.8);

    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.globalAlpha = Math.min(1, this.shadeAlpha * visibility);
    ctx.scale(scaleX, 1);
    ctx.rotate(this.pitch);

    switch (this.species.id) {
      case 'manta':
        this._drawManta(ctx, s, c, wag, bioBoost, depthDim);
        break;
      case 'angelfish':
        this._drawAngelfish(ctx, s, c, wag, finBeat, bioBoost, depthDim);
        break;
      case 'tang':
        this._drawTang(ctx, s, c, wag, finBeat, bioBoost, depthDim);
        break;
      case 'cardinal':
        this._drawCardinal(ctx, s, c, wag, finBeat, bioBoost, elapsed);
        break;
      case 'anthias':
        this._drawAnthias(ctx, s, c, wag, finBeat, bioBoost);
        break;
      case 'chromis':
      default:
        this._drawChromis(ctx, s, c, wag, finBeat, bioBoost);
        break;
    }

    ctx.restore();
  }

  _drawChromis(ctx, s, c, wag, finBeat, bioBoost) {
    const tailWag = wag * s * 0.16;

    // Forked swallowtail.
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.moveTo(-s * 0.7, 0);
    ctx.quadraticCurveTo(-s * 1.15, -s * 0.34 + tailWag * 0.5, -s * 1.42, -s * 0.42 + tailWag);
    ctx.quadraticCurveTo(-s * 1.06, tailWag * 0.5, -s * 1.42, s * 0.42 + tailWag);
    ctx.quadraticCurveTo(-s * 1.15, s * 0.34 + tailWag * 0.5, -s * 0.7, 0);
    ctx.fill();

    // Sleek dorsal & anal fins.
    ctx.beginPath();
    ctx.moveTo(-s * 0.38, -s * 0.3);
    ctx.quadraticCurveTo(-s * 0.56, -s * 0.58, -s * 0.05, -s * 0.35);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 0.45, s * 0.28);
    ctx.quadraticCurveTo(-s * 0.62, s * 0.5, -s * 0.15, s * 0.31);
    ctx.fill();

    // Streamlined countershaded body.
    const grad = ctx.createLinearGradient(0, -s * 0.42, 0, s * 0.42);
    grad.addColorStop(0, c.top);
    grad.addColorStop(0.54, c.mid);
    grad.addColorStop(1, c.belly);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 0.92, 0);
    ctx.bezierCurveTo(s * 0.48, -s * 0.48, -s * 0.38, -s * 0.44, -s * 0.82, 0);
    ctx.bezierCurveTo(-s * 0.38, s * 0.44, s * 0.48, s * 0.46, s * 0.92, 0);
    ctx.fill();

    // Bioluminescent dorsal rim line.
    ctx.strokeStyle = c.bio;
    ctx.lineWidth = Math.max(0.8, s * 0.055);
    ctx.globalAlpha *= Math.min(1, 0.72 * bioBoost);
    ctx.beginPath();
    ctx.moveTo(s * 0.62, -s * 0.16);
    ctx.quadraticCurveTo(s * 0.05, -s * 0.35, -s * 0.62, -s * 0.12);
    ctx.stroke();

    // Subtle fluttering pectoral fin & eye.
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.ellipse(s * 0.14, s * 0.1 + finBeat * 1.4, s * 0.24, s * 0.08, -0.3 + finBeat * 0.25, 0, Math.PI * 2);
    ctx.fill();

    this._drawEye(ctx, s * 0.56, -s * 0.07, s * 0.095, c.eye);
  }

  _drawTang(ctx, s, c, wag, finBeat, bioBoost, depthDim) {
    const tailWag = wag * s * 0.14;

    // Bright golden crescent tail.
    ctx.fillStyle = c.accent;
    ctx.globalAlpha *= Math.min(1, 0.88 * bioBoost * depthDim + 0.14);
    ctx.beginPath();
    ctx.moveTo(-s * 0.62, 0);
    ctx.quadraticCurveTo(-s * 0.98, -s * 0.38 + tailWag * 0.5, -s * 1.18, -s * 0.44 + tailWag);
    ctx.quadraticCurveTo(-s * 0.94, tailWag * 0.4, -s * 1.18, s * 0.44 + tailWag);
    ctx.quadraticCurveTo(-s * 0.98, s * 0.38 + tailWag * 0.5, -s * 0.62, 0);
    ctx.fill();

    // Flowing rounded dorsal & anal fins.
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.moveTo(s * 0.28, -s * 0.56);
    ctx.quadraticCurveTo(-s * 0.24, -s * 0.82, -s * 0.66, -s * 0.24);
    ctx.lineTo(-s * 0.45, -s * 0.2);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(s * 0.14, s * 0.56);
    ctx.quadraticCurveTo(-s * 0.32, s * 0.78, -s * 0.64, s * 0.22);
    ctx.lineTo(-s * 0.4, s * 0.18);
    ctx.closePath();
    ctx.fill();

    // Iconic deep-oval tang body.
    const grad = ctx.createLinearGradient(0, -s * 0.65, 0, s * 0.65);
    grad.addColorStop(0, c.top);
    grad.addColorStop(0.58, c.mid);
    grad.addColorStop(1, c.belly);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 0.86, s * 0.04);
    ctx.bezierCurveTo(s * 0.54, -s * 0.78, -s * 0.44, -s * 0.72, -s * 0.74, 0);
    ctx.bezierCurveTo(-s * 0.44, s * 0.72, s * 0.54, s * 0.78, s * 0.86, s * 0.04);
    ctx.fill();

    // Delicate dark royal curve accent.
    ctx.strokeStyle = 'rgba(4, 12, 32, 0.55)';
    ctx.lineWidth = Math.max(1.2, s * 0.09);
    ctx.beginPath();
    ctx.moveTo(s * 0.38, -s * 0.34);
    ctx.bezierCurveTo(-s * 0.15, -s * 0.38, -s * 0.5, -s * 0.15, -s * 0.62, 0);
    ctx.stroke();

    // Pectoral fin with subtle golden edge.
    ctx.fillStyle = 'rgba(232, 182, 77, 0.48)';
    ctx.beginPath();
    ctx.ellipse(s * 0.12, s * 0.16 + finBeat * 1.6, s * 0.26, s * 0.11, -0.35 + finBeat * 0.2, 0, Math.PI * 2);
    ctx.fill();

    this._drawEye(ctx, s * 0.46, -s * 0.14, s * 0.088, c.eye);
  }

  _drawCardinal(ctx, s, c, wag, finBeat, bioBoost, elapsed) {
    const tailWag = wag * s * 0.15;
    const pulse = 0.72 + 0.28 * Math.sin(elapsed * 2.2 + this.seed);

    // Tall delicate filamentous dorsal & anal rays.
    ctx.strokeStyle = c.bio;
    ctx.lineWidth = Math.max(0.8, s * 0.045);
    ctx.globalAlpha *= 0.65 * bioBoost;
    ctx.beginPath();
    ctx.moveTo(s * 0.04, -s * 0.42);
    ctx.quadraticCurveTo(-s * 0.42, -s * 1.05, -s * 0.78, -s * 0.9 + tailWag * 0.3);
    ctx.moveTo(-s * 0.06, s * 0.38);
    ctx.quadraticCurveTo(-s * 0.42, s * 0.94, -s * 0.76, s * 0.8 + tailWag * 0.3);
    ctx.stroke();

    // Translucent forked tail.
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.moveTo(-s * 0.56, 0);
    ctx.lineTo(-s * 1.24, -s * 0.48 + tailWag);
    ctx.lineTo(-s * 0.92, tailWag * 0.4);
    ctx.lineTo(-s * 1.24, s * 0.48 + tailWag);
    ctx.closePath();
    ctx.fill();

    // Semi-translucent compact body.
    const grad = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
    grad.addColorStop(0, c.top);
    grad.addColorStop(0.55, c.mid);
    grad.addColorStop(1, c.belly);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 0.78, 0);
    ctx.bezierCurveTo(s * 0.42, -s * 0.56, -s * 0.36, -s * 0.52, -s * 0.68, 0);
    ctx.bezierCurveTo(-s * 0.36, s * 0.52, s * 0.42, s * 0.56, s * 0.78, 0);
    ctx.fill();

    // Subtle bioluminescent lateral lantern stripe.
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = Math.max(1.1, s * 0.065);
    ctx.globalAlpha *= Math.min(1, pulse * bioBoost);
    ctx.beginPath();
    ctx.moveTo(s * 0.32, s * 0.06);
    ctx.lineTo(-s * 0.42, s * 0.02);
    ctx.stroke();

    // Pectoral & oversized nocturnal eye.
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.ellipse(s * 0.05, s * 0.14 + finBeat * 1.3, s * 0.22, s * 0.08, -0.3 + finBeat * 0.25, 0, Math.PI * 2);
    ctx.fill();

    this._drawEye(ctx, s * 0.4, -s * 0.08, s * 0.115, c.eye);
  }

  _drawAngelfish(ctx, s, c, wag, finBeat, bioBoost, depthDim) {
    const trail = wag * s * 0.2;

    // Sweeping vertical dorsal & ventral ribbon fins.
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.moveTo(s * 0.16, -s * 0.52);
    ctx.bezierCurveTo(-s * 0.18, -s * 1.48, -s * 0.68, -s * 1.56, -s * 1.05, -s * 1.24 + trail * 0.65);
    ctx.quadraticCurveTo(-s * 0.56, -s * 0.85, -s * 0.48, -s * 0.28);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(s * 0.12, s * 0.52);
    ctx.bezierCurveTo(-s * 0.18, s * 1.42, -s * 0.68, s * 1.5, -s * 1.05, s * 1.2 + trail * 0.65);
    ctx.quadraticCurveTo(-s * 0.56, s * 0.82, -s * 0.48, s * 0.28);
    ctx.closePath();
    ctx.fill();

    // Delicate fan tail.
    ctx.beginPath();
    ctx.moveTo(-s * 0.54, 0);
    ctx.quadraticCurveTo(-s * 0.94, -s * 0.34 + trail * 0.45, -s * 1.18, -s * 0.42 + trail);
    ctx.quadraticCurveTo(-s * 0.92, trail * 0.4, -s * 1.18, s * 0.42 + trail);
    ctx.quadraticCurveTo(-s * 0.94, s * 0.34 + trail * 0.45, -s * 0.54, 0);
    ctx.fill();

    // Tall diamond silhouette body.
    const grad = ctx.createLinearGradient(0, -s * 0.72, 0, s * 0.72);
    grad.addColorStop(0, c.top);
    grad.addColorStop(0.55, c.mid);
    grad.addColorStop(1, c.belly);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 0.78, 0);
    ctx.bezierCurveTo(s * 0.36, -s * 0.82, -s * 0.34, -s * 0.78, -s * 0.64, 0);
    ctx.bezierCurveTo(-s * 0.34, s * 0.78, s * 0.36, s * 0.82, s * 0.78, 0);
    ctx.fill();

    // Vertical twilight stripes.
    ctx.strokeStyle = c.bio;
    ctx.globalAlpha *= 0.42 * bioBoost * depthDim;
    ctx.lineWidth = Math.max(1.2, s * 0.08);
    for (const bx of [0.22, -0.06, -0.34]) {
      const hFrac = bx === -0.06 ? 0.56 : 0.42;
      ctx.beginPath();
      ctx.moveTo(s * bx, -s * hFrac);
      ctx.quadraticCurveTo(s * (bx - 0.08), 0, s * bx, s * hFrac);
      ctx.stroke();
    }

    // Trailing slender ventral streamers.
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = Math.max(0.8, s * 0.035);
    ctx.beginPath();
    ctx.moveTo(s * 0.24, s * 0.45);
    ctx.quadraticCurveTo(s * 0.02, s * 0.98, -s * 0.32, s * 1.18 + finBeat * 2.5);
    ctx.stroke();

    this._drawEye(ctx, s * 0.42, -s * 0.08, s * 0.085, c.eye);
  }

  _drawAnthias(ctx, s, c, wag, finBeat, bioBoost) {
    const tailWag = wag * s * 0.16;

    // Graceful sweeping lyretail.
    ctx.fillStyle = c.accent;
    ctx.globalAlpha *= 0.82;
    ctx.beginPath();
    ctx.moveTo(-s * 0.66, 0);
    ctx.bezierCurveTo(-s * 1.05, -s * 0.24, -s * 1.32, -s * 0.54 + tailWag * 0.6, -s * 1.62, -s * 0.46 + tailWag);
    ctx.quadraticCurveTo(-s * 1.08, tailWag * 0.4, -s * 1.62, s * 0.46 + tailWag);
    ctx.bezierCurveTo(-s * 1.32, s * 0.54 + tailWag * 0.6, -s * 1.05, s * 0.24, -s * 0.66, 0);
    ctx.fill();

    // Elongated dorsal crest.
    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.moveTo(s * 0.22, -s * 0.32);
    ctx.quadraticCurveTo(-s * 0.18, -s * 0.68, -s * 0.58, -s * 0.26);
    ctx.closePath();
    ctx.fill();

    // Warm rose-coral streamlined body.
    const grad = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.4);
    grad.addColorStop(0, c.top);
    grad.addColorStop(0.55, c.mid);
    grad.addColorStop(1, c.belly);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 0.94, 0);
    ctx.bezierCurveTo(s * 0.46, -s * 0.44, -s * 0.38, -s * 0.42, -s * 0.78, 0);
    ctx.bezierCurveTo(-s * 0.38, s * 0.42, s * 0.46, s * 0.44, s * 0.94, 0);
    ctx.fill();

    // Subtle shimmer highlight along flank.
    ctx.strokeStyle = c.bio;
    ctx.lineWidth = Math.max(0.8, s * 0.05);
    ctx.globalAlpha *= Math.min(1, 0.65 * bioBoost);
    ctx.beginPath();
    ctx.moveTo(s * 0.56, -s * 0.1);
    ctx.quadraticCurveTo(0, -s * 0.28, -s * 0.54, -s * 0.08);
    ctx.stroke();

    ctx.fillStyle = c.fin;
    ctx.beginPath();
    ctx.ellipse(s * 0.14, s * 0.12 + finBeat * 1.3, s * 0.24, s * 0.08, -0.3 + finBeat * 0.22, 0, Math.PI * 2);
    ctx.fill();

    this._drawEye(ctx, s * 0.54, -s * 0.06, s * 0.09, c.eye);
  }

  _drawManta(ctx, s, c, wag, bioBoost, depthDim) {
    const wingBeat = wag; // Smooth slow soaring beat.

    // Whip-thin trailing tail.
    ctx.strokeStyle = c.mid;
    ctx.lineWidth = Math.max(1.1, s * 0.025);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-s * 0.48, 0);
    ctx.quadraticCurveTo(-s * 0.98, wingBeat * s * 0.08, -s * 1.56, wingBeat * s * 0.16);
    ctx.stroke();

    // Sweeping back wing (depth-layered behind body).
    ctx.fillStyle = c.top;
    ctx.beginPath();
    ctx.moveTo(s * 0.56, -s * 0.04);
    ctx.bezierCurveTo(
      s * 0.18,
      -s * (0.48 - wingBeat * 0.16),
      -s * 0.32,
      -s * (0.64 - wingBeat * 0.22),
      -s * 0.46,
      -s * (0.28 - wingBeat * 0.1)
    );
    ctx.quadraticCurveTo(-s * 0.34, -s * 0.06, -s * 0.56, 0);
    ctx.closePath();
    ctx.fill();

    // Central soaring fuselage.
    const grad = ctx.createLinearGradient(0, -s * 0.18, 0, s * 0.22);
    grad.addColorStop(0, c.top);
    grad.addColorStop(0.55, c.mid);
    grad.addColorStop(1, c.belly);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(s * 0.72, -s * 0.02);
    ctx.bezierCurveTo(s * 0.28, -s * 0.22, -s * 0.28, -s * 0.18, -s * 0.56, 0);
    ctx.bezierCurveTo(-s * 0.22, s * 0.22, s * 0.28, s * 0.22, s * 0.72, s * 0.02);
    ctx.closePath();
    ctx.fill();

    // Foreground undulating pectoral wing.
    const wingTipY = s * (0.46 + wingBeat * 0.26);
    const wingGrad = ctx.createLinearGradient(0, 0, -s * 0.2, wingTipY);
    wingGrad.addColorStop(0, c.mid);
    wingGrad.addColorStop(0.75, c.top);
    wingGrad.addColorStop(1, c.belly);
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(s * 0.46, s * 0.04);
    ctx.bezierCurveTo(
      s * 0.14,
      s * (0.36 + wingBeat * 0.14),
      -s * 0.16,
      wingTipY,
      -s * 0.36,
      wingTipY * 0.88
    );
    ctx.quadraticCurveTo(-s * 0.3, s * 0.18, -s * 0.5, 0);
    ctx.closePath();
    ctx.fill();

    // Faint bioluminescent rim lining leading wing edge.
    ctx.strokeStyle = c.bio;
    ctx.lineWidth = Math.max(0.8, s * 0.025);
    ctx.globalAlpha *= Math.min(1, 0.75 * bioBoost * depthDim);
    ctx.beginPath();
    ctx.moveTo(s * 0.44, s * 0.04);
    ctx.bezierCurveTo(
      s * 0.14,
      s * (0.35 + wingBeat * 0.14),
      -s * 0.16,
      wingTipY,
      -s * 0.36,
      wingTipY * 0.88
    );
    ctx.stroke();

    // Graceful cephalic horns flanking the front.
    ctx.strokeStyle = c.belly;
    ctx.lineWidth = Math.max(1.2, s * 0.045);
    ctx.beginPath();
    ctx.moveTo(s * 0.64, -s * 0.05);
    ctx.quadraticCurveTo(s * 0.84, -s * 0.12, s * 0.9, -s * 0.04);
    ctx.moveTo(s * 0.64, s * 0.05);
    ctx.quadraticCurveTo(s * 0.84, s * 0.12, s * 0.9, s * 0.05);
    ctx.stroke();
  }

  _drawEye(ctx, x, y, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(220, 248, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(x + r * 0.3, y - r * 0.3, Math.max(0.6, r * 0.32), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
