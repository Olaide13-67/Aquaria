/**
 * AQUARIA — Underwater Environment System
 * Builds layered procedural deep-ocean scenery using cached offscreen buffers
 * for static geology (trench ridges, rock arches, seabed, boulders, corals)
 * and lightweight animated systems (kelp fronds, seagrass, sea fans, soft
 * anemones, marine snow, bioluminescent plankton, and micro-bubbles).
 */

import { createSeededRandom } from '../engine/Renderer.js';

export class Environment {
  /**
   * @param {import('../engine/Renderer.js').Renderer} renderer
   * @param {import('./Lighting.js').Lighting} lighting
   */
  constructor(renderer, lighting) {
    this.renderer = renderer;
    this.lighting = lighting;

    this.currentStrength = 1; // 0.45 = calm, 1 = gentle, 1.85 = surge
    this._needsBake = true;

    // Animated scenery collections rebuilt on resize.
    this.kelpFronds = [];
    this.seagrassTufts = [];
    this.seaFans = [];
    this.anemones = [];
    this.glowAnchors = [];
    this.bubbleVents = [];

    // Pre-allocated particle pools reused in place (zero per-frame GC churn).
    this.snowParticles = [];
    this.planktonParticles = [];
    this.bubbles = [];

    // Lightweight cluster emitter state so bubbles occasionally rise in natural groups.
    this._bubbleCluster = { remaining: 0, ventX: 0, ventY: 0, depth: 0.8 };
    this._lastBudget = { snow: 0, plankton: 0, bubbles: 0 };
  }

  setCurrentStrength(multiplier) {
    this.currentStrength = multiplier;
  }

  invalidate() {
    this._needsBake = true;
  }

  /**
   * Smooth seabed elevation function shared across scenery grounding and caustics.
   */
  getSeabedY(x) {
    const w = this.renderer.width;
    const h = this.renderer.height;
    const nx = w > 0 ? x / w : 0;

    return (
      h * 0.855 +
      Math.sin(nx * Math.PI * 2.1 - 0.5) * (h * 0.028) +
      Math.cos(nx * Math.PI * 4.4 + 0.7) * (h * 0.011) -
      // Gentle lifted sand banks along the far left and right flanks for framing.
      Math.pow(Math.max(0, Math.abs(nx - 0.5) - 0.14) / 0.36, 1.8) * (h * 0.055)
    );
  }

  /**
   * Bake all static procedural layers into offscreen canvases and initialize
   * dynamic plant anchors and pooled particles.
   */
  rebuild(budget) {
    this._bakeFarRidges();
    this._bakeMidReefAndArch();
    this._bakeSeabed();
    this._buildFloraAndGlows();
    this._syncParticlePools(budget);
    this._needsBake = false;
  }

  _bakeFarRidges() {
    const { ctx } = this.renderer.acquireLayer('farRidges');
    const w = this.renderer.width;
    const h = this.renderer.height;
    const p = this.lighting.preset;

    // Distant hazy canyon range framing the bright central abyssal channel.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const nx = i / steps;
      const x = nx * w;
      const valleyDip = Math.exp(-Math.pow((nx - 0.5) / 0.24, 2)) * 0.14;
      const ridge =
        0.58 +
        valleyDip -
        Math.sin(nx * Math.PI * 3.2 + 0.4) * 0.055 -
        Math.sin(nx * Math.PI * 7.8 + 1.3) * 0.022;
      ctx.lineTo(x, h * ridge);
    }
    ctx.lineTo(w, h);
    ctx.closePath();

    const farGrad = ctx.createLinearGradient(0, h * 0.48, 0, h * 0.92);
    farGrad.addColorStop(0, p.farRidge);
    farGrad.addColorStop(1, p.waterAbyss);
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = farGrad;
    ctx.fill();
    ctx.restore();

    // Closer layered seamount silhouettes.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= steps; i++) {
      const nx = i / steps;
      const x = nx * w;
      const valley = Math.exp(-Math.pow((nx - 0.48) / 0.22, 2)) * 0.16;
      const ridge =
        0.65 +
        valley -
        Math.cos(nx * Math.PI * 2.6 - 0.2) * 0.055 -
        Math.sin(nx * Math.PI * 6.5 + 2.4) * 0.028;
      ctx.lineTo(x, h * ridge);
    }
    ctx.lineTo(w, h);
    ctx.closePath();

    const nearGrad = ctx.createLinearGradient(0, h * 0.55, 0, h * 0.98);
    nearGrad.addColorStop(0, p.nearRidge);
    nearGrad.addColorStop(1, p.waterAbyss);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = nearGrad;
    ctx.fill();
    ctx.restore();
  }

  _bakeMidReefAndArch() {
    const { ctx } = this.renderer.acquireLayer('midReef');
    const w = this.renderer.width;
    const h = this.renderer.height;
    const p = this.lighting.preset;
    const rand = createSeededRandom(42071);

    // Subtle left rocky shelf & rising spire.
    this._drawRockMass(
      ctx,
      [
        [-0.04, 1.02],
        [-0.04, 0.58],
        [0.05, 0.53],
        [0.11, 0.57],
        [0.145, 0.65],
        [0.19, 0.69],
        [0.24, 0.77],
        [0.31, 0.87],
        [0.32, 1.02],
      ],
      w,
      h,
      p,
      rand
    );

    // Graceful submerged geological overhang on left-midground.
    this._drawRockMass(
      ctx,
      [
        [0.18, 0.89],
        [0.20, 0.78],
        [0.255, 0.735],
        [0.315, 0.76],
        [0.35, 0.82],
        [0.375, 0.89],
      ],
      w,
      h,
      p,
      rand,
      true
    );

    // Right tiered volcanic reef outcrop balancing composition while keeping center open.
    this._drawRockMass(
      ctx,
      [
        [1.04, 1.02],
        [1.04, 0.52],
        [0.95, 0.49],
        [0.88, 0.56],
        [0.835, 0.62],
        [0.775, 0.66],
        [0.74, 0.74],
        [0.68, 0.81],
        [0.635, 0.90],
        [0.64, 1.02],
      ],
      w,
      h,
      p,
      rand
    );

    // Distant delicate branching silhouette corals perched firmly on mid-ground ridges.
    this._drawBranchingCoral(ctx, w * 0.048, h * 0.592, Math.min(w, h) * 0.056, -Math.PI * 0.53, 3, p.coralTeal, 0.4, rand);
    this._drawBranchingCoral(ctx, w * 0.095, h * 0.585, Math.min(w, h) * 0.075, -Math.PI * 0.48, 3, p.coralTeal, 0.46, rand);
    this._drawBranchingCoral(ctx, w * 0.255, h * 0.765, Math.min(w, h) * 0.068, -Math.PI * 0.52, 3, p.coralCyan, 0.52, rand);
    this._drawBranchingCoral(ctx, w * 0.84, h * 0.655, Math.min(w, h) * 0.082, -Math.PI * 0.5, 4, p.coralViolet, 0.48, rand);
    this._drawBranchingCoral(ctx, w * 0.775, h * 0.705, Math.min(w, h) * 0.062, -Math.PI * 0.46, 3, p.coralCyan, 0.55, rand);
    this._drawBranchingCoral(ctx, w * 0.945, h * 0.56, Math.min(w, h) * 0.058, -Math.PI * 0.48, 3, p.coralTeal, 0.42, rand);

    // Clustered tube sponges on left ledge, overhang shoulder, and right terraces.
    this._drawTubeCorals(ctx, w * 0.145, h * 0.675, Math.min(w, h) * 0.055, p.coralViolet, 0.62, rand);
    this._drawTubeCorals(ctx, w * 0.312, h * 0.805, Math.min(w, h) * 0.044, p.coralTeal, 0.58, rand);
    this._drawTubeCorals(ctx, w * 0.725, h * 0.818, Math.min(w, h) * 0.044, p.coralViolet, 0.5, rand);
    this._drawTubeCorals(ctx, w * 0.90, h * 0.565, Math.min(w, h) * 0.062, p.coralCyan, 0.56, rand);

    // Subtle organic staghorn-bud reef tufts seated right on rock shoulders.
    this._drawMiniReefTuft(ctx, w * 0.214, h * 0.775, Math.min(w, h) * 0.026, p.coralCyan, 0.46, rand);
    this._drawMiniReefTuft(ctx, w * 0.865, h * 0.618, Math.min(w, h) * 0.028, p.coralCyan, 0.44, rand);
  }

  _drawMiniReefTuft(ctx, cx, cy, size, color, alpha, rand) {
    const stems = 5;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (let i = 0; i < stems; i++) {
      const spread = (i / (stems - 1) - 0.5) * 1.15;
      const len = size * (0.65 + rand() * 0.48);
      const ex = cx + Math.sin(spread) * len;
      const ey = cy - Math.cos(spread) * len;

      ctx.globalAlpha = alpha * 0.72;
      ctx.lineWidth = 1.35 + rand() * 0.55;
      ctx.beginPath();
      ctx.moveTo(cx + (i - 2) * 2.2, cy);
      ctx.quadraticCurveTo(cx + Math.sin(spread) * len * 0.4, cy - len * 0.55, ex, ey);
      ctx.stroke();

      ctx.globalAlpha = Math.min(1, alpha * 0.95);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.35 + rand() * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawRockMass(ctx, points, w, h, p, rand, isHighlightLedge = false) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(points[0][0] * w, points[0][1] * h);

    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const cpx = ((prev[0] + curr[0]) * 0.5) * w;
      const cpy = ((prev[1] + curr[1]) * 0.5) * h;
      ctx.quadraticCurveTo(prev[0] * w, prev[1] * h, cpx, cpy);
    }

    const last = points[points.length - 1];
    ctx.lineTo(last[0] * w, last[1] * h);
    ctx.closePath();

    const minY = Math.min(...points.map((pt) => pt[1])) * h;
    const maxY = Math.max(...points.map((pt) => pt[1])) * h;

    const grad = ctx.createLinearGradient(0, minY, 0, maxY);
    grad.addColorStop(0, isHighlightLedge ? p.rockMid : p.rockBase);
    grad.addColorStop(0.55, p.rockBase);
    grad.addColorStop(1, p.rockShadow);
    ctx.fillStyle = grad;
    ctx.fill();

    // Clip interior for subtle geological strata and mineral speckling.
    ctx.save();
    ctx.clip();

    const strataCount = isHighlightLedge ? 4 : 7;
    for (let s = 0; s < strataCount; s++) {
      const sy = minY + ((maxY - minY) * (s + 0.4)) / strataCount;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.bezierCurveTo(
        w * 0.25,
        sy + (rand() - 0.5) * 28,
        w * 0.75,
        sy + (rand() - 0.5) * 28,
        w,
        sy + (rand() - 0.5) * 18
      );
      ctx.strokeStyle = s % 2 === 0 ? 'rgba(90, 210, 232, 0.055)' : 'rgba(1, 6, 14, 0.28)';
      ctx.lineWidth = 1.5 + rand() * 3.5;
      ctx.stroke();
    }

    // Soft top-facing rim glow tracing the exact quadratic rock silhouette.
    ctx.restore();
    ctx.beginPath();
    const topEnd = Math.max(2, Math.floor(points.length * 0.72));
    ctx.moveTo(points[0][0] * w, points[0][1] * h);
    for (let i = 1; i < topEnd; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const cpx = ((prev[0] + curr[0]) * 0.5) * w;
      const cpy = ((prev[1] + curr[1]) * 0.5) * h;
      ctx.quadraticCurveTo(prev[0] * w, prev[1] * h, cpx, cpy);
    }
    ctx.strokeStyle = p.rockRim;
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  _drawBranchingCoral(ctx, x, y, length, angle, depth, color, alpha, rand) {
    if (depth <= 0 || length < 5) return;

    const ex = x + Math.cos(angle) * length;
    const ey = y + Math.sin(angle) * length;
    const cpx = x + Math.cos(angle + (rand() - 0.5) * 0.35) * (length * 0.55);
    const cpy = y + Math.sin(angle + (rand() - 0.5) * 0.35) * (length * 0.55);

    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha * (0.45 + depth * 0.14);
    ctx.lineWidth = Math.max(1.2, depth * 1.45);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(cpx, cpy, ex, ey);
    ctx.stroke();

    // Soft luminous polyp tip on terminal branches.
    if (depth === 1) {
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha * 0.9;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.8 + rand() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const branches = 2 + (rand() > 0.68 ? 1 : 0);
    for (let b = 0; b < branches; b++) {
      const spread = branches === 2 ? (b === 0 ? -0.44 : 0.44) : (b - 1) * 0.52;
      this._drawBranchingCoral(
        ctx,
        ex,
        ey,
        length * (0.64 + rand() * 0.14),
        angle + spread + (rand() - 0.5) * 0.18,
        depth - 1,
        color,
        alpha,
        rand
      );
    }
  }

  _drawTubeCorals(ctx, x, y, size, color, alpha, rand) {
    const count = 5;
    ctx.save();
    for (let i = 0; i < count; i++) {
      const ox = (i - (count - 1) / 2) * (size * 0.24) + (rand() - 0.5) * 4;
      const th = size * (0.58 + rand() * 0.55);
      const tw = size * (0.14 + rand() * 0.06);
      const tilt = (i - 2) * 0.09;

      ctx.save();
      ctx.translate(x + ox, y);
      ctx.rotate(tilt);

      const grad = ctx.createLinearGradient(0, -th, 0, 0);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(5, 18, 32, 0.92)');

      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-tw * 0.45, 0);
      ctx.lineTo(-tw * 0.62, -th);
      ctx.lineTo(tw * 0.62, -th);
      ctx.lineTo(tw * 0.45, 0);
      ctx.closePath();
      ctx.fill();

      // Dark hollow opening rim.
      ctx.globalAlpha = alpha * 0.95;
      ctx.fillStyle = 'rgba(4, 14, 24, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, -th, tw * 0.62, tw * 0.26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();
  }

  _bakeSeabed() {
    const { ctx } = this.renderer.acquireLayer('seabed');
    const w = this.renderer.width;
    const h = this.renderer.height;
    const p = this.lighting.preset;
    const rand = createSeededRandom(91337);

    // Distant secondary sand dune ridge.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    const step = Math.max(18, Math.floor(w / 48));
    for (let x = 0; x <= w + step; x += step) {
      ctx.lineTo(x, this.getSeabedY(x) - 18 + Math.sin(x * 0.008) * 7);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    const backGrad = ctx.createLinearGradient(0, h * 0.78, 0, h);
    backGrad.addColorStop(0, p.sandBack);
    backGrad.addColorStop(1, p.waterAbyss);
    ctx.fillStyle = backGrad;
    ctx.fill();
    ctx.restore();

    // Main sculpted foreground sandy seafloor.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + step; x += step) {
      ctx.lineTo(x, this.getSeabedY(x));
    }
    ctx.lineTo(w, h);
    ctx.closePath();

    const sandGrad = ctx.createLinearGradient(0, h * 0.80, 0, h);
    sandGrad.addColorStop(0, p.sandBack);
    sandGrad.addColorStop(0.32, p.sandFront);
    sandGrad.addColorStop(1, '#020810');
    ctx.fillStyle = sandGrad;
    ctx.fill();

    // Clip interior for subtle curved sand ripples.
    ctx.save();
    ctx.clip();
    for (let r = 0; r < 6; r++) {
      const yBase = h * (0.865 + r * 0.025);
      ctx.beginPath();
      ctx.moveTo(0, yBase);
      for (let x = 0; x <= w + step; x += step) {
        const y = yBase + Math.sin(x * 0.011 + r * 1.4) * (4 + r * 0.8);
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = p.sandHighlight;
      ctx.globalAlpha = 0.42 - r * 0.055;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Subtle mineral grain flecks embedded in the sand.
    ctx.fillStyle = p.coralCyan;
    for (let g = 0; g < 90; g++) {
      const gx = rand() * w;
      const gy = this.getSeabedY(gx) + 6 + rand() * (h * 0.14);
      ctx.globalAlpha = 0.04 + rand() * 0.09;
      ctx.beginPath();
      ctx.arc(gx, gy, 0.7 + rand() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Soft bright shoreline crest where light kisses the top curve of the dune.
    ctx.beginPath();
    for (let x = 0; x <= w + step; x += step) {
      const y = this.getSeabedY(x);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = p.sandHighlight;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // Grounded foreground boulders & pebbles with subtle contact shadows.
    const rockSpecs = [
      { x: 0.08, rx: 0.055, ry: 0.028 },
      { x: 0.17, rx: 0.036, ry: 0.019 },
      { x: 0.29, rx: 0.028, ry: 0.014 },
      { x: 0.67, rx: 0.032, ry: 0.016 },
      { x: 0.76, rx: 0.052, ry: 0.027 },
      { x: 0.89, rx: 0.064, ry: 0.032 },
      { x: 0.44, rx: 0.017, ry: 0.008 },
      { x: 0.56, rx: 0.022, ry: 0.01 },
    ];

    for (const spec of rockSpecs) {
      const cx = spec.x * w;
      const base = this.getSeabedY(cx) + 4;
      const rx = spec.rx * Math.max(w * 0.8, 480);
      const ry = spec.ry * Math.max(h, 460);

      // Contact shadow.
      ctx.save();
      ctx.fillStyle = 'rgba(1, 5, 11, 0.58)';
      ctx.beginPath();
      ctx.ellipse(cx + 3, base + ry * 0.28, rx * 1.15, ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      // Smooth rounded stone body.
      const stoneGrad = ctx.createLinearGradient(cx - rx * 0.3, base - ry, cx + rx * 0.4, base + ry * 0.6);
      stoneGrad.addColorStop(0, p.rockMid);
      stoneGrad.addColorStop(0.55, p.rockBase);
      stoneGrad.addColorStop(1, p.rockShadow);
      ctx.fillStyle = stoneGrad;
      ctx.beginPath();
      ctx.moveTo(cx - rx, base + ry * 0.15);
      ctx.bezierCurveTo(cx - rx * 0.9, base - ry * 0.9, cx + rx * 0.3, base - ry * 1.15, cx + rx, base + ry * 0.08);
      ctx.bezierCurveTo(cx + rx * 0.7, base + ry * 0.48, cx - rx * 0.6, base + ry * 0.5, cx - rx, base + ry * 0.15);
      ctx.closePath();
      ctx.fill();

      // Soft rim light hugging the exact upper curve of the boulder.
      ctx.strokeStyle = p.rockRim;
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - rx * 0.94, base + ry * 0.08);
      ctx.bezierCurveTo(cx - rx * 0.84, base - ry * 0.86, cx + rx * 0.28, base - ry * 1.1, cx + rx * 0.92, base - ry * 0.02);
      ctx.stroke();
      ctx.restore();
    }

    // Brain-coral domes tucked solidly onto foreground stone clusters & reef edges.
    this._drawBrainCoralDome(ctx, w * 0.115, this.getSeabedY(w * 0.115) - 6, Math.min(w, h) * 0.044, p.coralCyan, p.coralTeal);
    this._drawBrainCoralDome(ctx, w * 0.215, this.getSeabedY(w * 0.215) - 2, Math.min(w, h) * 0.028, p.coralTeal, p.rockMid);
    this._drawBrainCoralDome(ctx, w * 0.805, this.getSeabedY(w * 0.805) - 5, Math.min(w, h) * 0.036, p.coralViolet, p.rockMid);
  }

  _drawBrainCoralDome(ctx, cx, cy, r, highlight, base) {
    ctx.save();
    const grad = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.35, r * 0.1, cx, cy, r * 1.1);
    grad.addColorStop(0, highlight);
    grad.addColorStop(0.58, base);
    grad.addColorStop(1, 'rgba(3, 12, 24, 0.95)');

    ctx.globalAlpha = 0.78;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.18, r * 0.76, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(cx + r * 1.18, cy + r * 0.12);
    ctx.ellipse(cx, cy + r * 0.12, r * 1.18, r * 0.26, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();

    // Organic ridge grooves.
    ctx.strokeStyle = 'rgba(200, 248, 255, 0.22)';
    ctx.lineWidth = 1.2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(cx + i * r * 0.28, cy + r * 0.05, r * 0.56, Math.PI * 1.16, Math.PI * 1.84);
      ctx.stroke();
    }
    ctx.restore();
  }

  _buildFloraAndGlows() {
    const w = this.renderer.width;
    const h = this.renderer.height;
    const rand = createSeededRandom(55213);

    // Tall sinuous kelp fronds framing left and right flanks (open center sightline).
    // Includes two softer mid-ground fronds for layered depth behind the foreground kelp.
    const kelpAnchors = [
      { nx: 0.055, height: 0.54, blades: 10, width: 3.4, depth: 0.9 },
      { nx: 0.092, height: 0.44, blades: 8, width: 2.8, depth: 0.75 },
      { nx: 0.132, height: 0.34, blades: 7, width: 2.4, depth: 0.65 },
      { nx: 0.172, height: 0.28, blades: 6, width: 2.0, depth: 0.48 },
      { nx: 0.828, height: 0.30, blades: 6, width: 2.1, depth: 0.5 },
      { nx: 0.875, height: 0.38, blades: 7, width: 2.6, depth: 0.7 },
      { nx: 0.918, height: 0.52, blades: 9, width: 3.2, depth: 0.88 },
      { nx: 0.955, height: 0.42, blades: 8, width: 2.7, depth: 0.78 },
    ];

    this.kelpFronds = kelpAnchors.map((spec, idx) => ({
      baseX: spec.nx * w,
      baseY: this.getSeabedY(spec.nx * w) + 8,
      length: spec.height * h,
      segments: 11,
      ptsX: new Float32Array(12),
      ptsY: new Float32Array(12),
      bladeCount: spec.blades,
      thickness: spec.width,
      phase: idx * 1.37 + rand() * 1.2,
      swayFreq: 0.42 + rand() * 0.22,
      swayAmp: (18 + rand() * 14) * Math.min(1.15, w / 1100) * (0.72 + spec.depth * 0.28),
      depth: spec.depth,
    }));

    // Foreground ribbon seagrass tufts along bottom floor edges.
    this.seagrassTufts = [];
    const tuftPositions = [0.03, 0.07, 0.15, 0.21, 0.24, 0.72, 0.78, 0.84, 0.91, 0.97];
    for (const nx of tuftPositions) {
      const bx = nx * w;
      const by = this.getSeabedY(bx) + 6 + rand() * 8;
      const bladeTotal = 4 + Math.floor(rand() * 3);
      for (let b = 0; b < bladeTotal; b++) {
        this.seagrassTufts.push({
          baseX: bx + (b - bladeTotal * 0.5) * (6 + rand() * 4),
          baseY: by + rand() * 4,
          height: h * (0.075 + rand() * 0.09),
          width: 3.5 + rand() * 2.5,
          lean: (rand() - 0.5) * 20,
          phase: rand() * Math.PI * 2,
          freq: 0.58 + rand() * 0.34,
          amp: 9 + rand() * 11,
          hueShift: rand() > 0.65 ? 'cyan' : 'teal',
        });
      }
    }

    // Swaying sea fans perched cleanly on rock overhangs & grounded on the right seabed slope.
    this.seaFans = [
      { x: w * 0.195, y: h * 0.79, size: Math.min(w, h) * 0.095, phase: 0.4, hue: 'violet' },
      { x: w * 0.698, y: this.getSeabedY(w * 0.698) + 2, size: Math.min(w, h) * 0.064, phase: 1.35, hue: 'cyan' },
      { x: w * 0.742, y: h * 0.778, size: Math.min(w, h) * 0.105, phase: 2.1, hue: 'cyan' },
    ];

    // Delicate swaying anemones with bioluminescent tips.
    this.anemones = [
      { x: w * 0.165, y: this.getSeabedY(w * 0.165) - 2, count: 6, len: Math.min(w, h) * 0.036, phase: 1.5, hue: 'cyan' },
      { x: w * 0.275, y: h * 0.76, count: 7, len: Math.min(w, h) * 0.045, phase: 0.9, hue: 'cyan' },
      { x: w * 0.845, y: this.getSeabedY(w * 0.845) - 2, count: 8, len: Math.min(w, h) * 0.042, phase: 2.7, hue: 'violet' },
    ];

    // Bioluminescent ambient glow coordinates matching key reef landmarks.
    this.glowAnchors = [
      { x: w * 0.115, y: this.getSeabedY(w * 0.115) - 10, radius: Math.min(w, h) * 0.18, intensity: 0.26, speed: 0.55, phase: 0.4, hue: 'cyan' },
      { x: w * 0.255, y: h * 0.72, radius: Math.min(w, h) * 0.16, intensity: 0.2, speed: 0.44, phase: 1.9, hue: 'cyan' },
      { x: w * 0.84, y: h * 0.59, radius: Math.min(w, h) * 0.2, intensity: 0.24, speed: 0.39, phase: 3.2, hue: 'violet' },
      { x: w * 0.775, y: h * 0.67, radius: Math.min(w, h) * 0.15, intensity: 0.18, speed: 0.62, phase: 4.1, hue: 'cyan' },
      { x: w * 0.805, y: this.getSeabedY(w * 0.805) - 12, radius: Math.min(w, h) * 0.15, intensity: 0.2, speed: 0.48, phase: 2.3, hue: 'violet' },
    ];

    // Three subtle natural bubble vents nestled at varied depths among rocks and sand.
    this.bubbleVents = [
      { x: w * 0.225, y: h * 0.79, depth: 0.78 },
      { x: w * 0.758, y: h * 0.75, depth: 0.94 },
      { x: w * 0.858, y: this.getSeabedY(w * 0.858) - 4, depth: 0.62 },
    ];
  }

  _syncParticlePools(budget) {
    const w = this.renderer.width;
    const h = this.renderer.height;

    const resizePool = (pool, targetCount, factory) => {
      while (pool.length < targetCount) {
        pool.push(factory(Math.random));
      }
      if (pool.length > targetCount) {
        pool.length = targetCount;
      }
    };

    resizePool(this.snowParticles, budget.snow, () => {
      const depth = 0.35 + Math.random() * 0.65;
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        depth,
        size: (0.55 + Math.random() * 1.35) * (0.62 + depth * 0.58),
        vx: -3.5 + Math.random() * 7,
        vy: (3.2 + Math.random() * 8.2) * (0.55 + depth * 0.55),
        wobbleAmp: (3.5 + Math.random() * 9) * (0.65 + depth * 0.45),
        wobbleFreq: 0.28 + Math.random() * 0.48,
        phase: Math.random() * Math.PI * 2,
        alpha: (0.12 + Math.random() * 0.28) * (0.55 + depth * 0.55),
        litBoost: Math.random() > 0.62 ? 1.4 : 1.0,
      };
    });

    resizePool(this.planktonParticles, budget.plankton, () => {
      const depth = 0.4 + Math.random() * 0.6;
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        depth,
        size: (0.9 + Math.random() * 1.75) * (0.68 + depth * 0.42),
        vx: -5.5 + Math.random() * 11,
        vy: -2.0 + Math.random() * 4.0,
        phase: Math.random() * Math.PI * 2,
        pulseFreq: 0.52 + Math.random() * 1.05,
        hue: Math.random() > 0.74 ? 'violet' : 'cyan',
        alpha: (0.26 + Math.random() * 0.48) * (0.58 + depth * 0.5),
      };
    });

    resizePool(this.bubbles, budget.bubbles, () => this._resetBubble({}, true));

    this._lastBudget = { ...budget };
  }

  _resetBubble(bubble, randomY = false) {
    const w = this.renderer.width;
    const h = this.renderer.height;

    let originX;
    let originY;
    let depth;

    if (!randomY && this._bubbleCluster.remaining > 0) {
      // Continue an active bubble cluster with subtle horizontal & vertical stagger.
      this._bubbleCluster.remaining -= 1;
      originX = this._bubbleCluster.ventX + (Math.random() - 0.5) * 16;
      originY = this._bubbleCluster.ventY + Math.random() * 16;
      depth = this._bubbleCluster.depth;
    } else {
      const vent = this.bubbleVents.length
        ? this.bubbleVents[Math.floor(Math.random() * this.bubbleVents.length)]
        : { x: w * 0.5, y: h * 0.85, depth: 0.8 };
      originX = vent.x + (Math.random() - 0.5) * 32;
      originY = vent.y + Math.random() * 10;
      depth = Math.max(0.45, Math.min(1.0, (vent.depth || 0.8) + (Math.random() - 0.5) * 0.2));

      // ~34% chance on fresh spawn to trigger a small rising cluster of 2–3 companion bubbles.
      if (!randomY && Math.random() < 0.34) {
        this._bubbleCluster.remaining = 1 + Math.floor(Math.random() * 2);
        this._bubbleCluster.ventX = originX;
        this._bubbleCluster.ventY = originY;
        this._bubbleCluster.depth = depth;
      }
    }

    // Varied size distribution: fine micro-bubbles, mid bubbles, and occasional larger bubbles.
    const roll = Math.random();
    const baseRadius =
      roll < 0.55
        ? 1.1 + Math.random() * 1.1
        : roll < 0.88
          ? 2.2 + Math.random() * 1.3
          : 3.5 + Math.random() * 1.4;

    bubble.depth = depth;
    bubble.originX = originX;
    bubble.x = originX;
    bubble.y = randomY ? Math.max(24, Math.random() * originY) : originY;
    bubble.radius = baseRadius * (0.68 + depth * 0.38);
    // Larger bubbles experience stronger buoyancy and rise faster.
    bubble.vy = (18 + baseRadius * 9.5 + Math.random() * 10) * (0.72 + depth * 0.34);
    bubble.wobbleAmp = (4 + Math.random() * 9) * (0.7 + depth * 0.35);
    bubble.wobbleFreq = 1.0 + Math.random() * 1.45;
    bubble.speedFreq = 0.55 + Math.random() * 0.85;
    bubble.phase = Math.random() * Math.PI * 2;
    bubble.alpha = (0.2 + Math.random() * 0.34) * (0.55 + depth * 0.5);
    return bubble;
  }

  /**
   * Update pooled particles using delta time. Zero object allocation per frame.
   */
  update(dt, motionScale, budget) {
    if (this._needsBake) {
      this.rebuild(budget);
    } else if (
      budget.snow !== this._lastBudget.snow ||
      budget.plankton !== this._lastBudget.plankton ||
      budget.bubbles !== this._lastBudget.bubbles
    ) {
      this._syncParticlePools(budget);
    }

    const w = this.renderer.width;
    const h = this.renderer.height;
    const flow = this.currentStrength * motionScale;
    const currentDrift = 8 * flow;

    // Marine snow drifts lazily downward with depth-dependent parallax.
    for (let i = 0; i < this.snowParticles.length; i++) {
      const pt = this.snowParticles[i];
      const depthScale = pt.depth || 0.7;
      pt.phase += pt.wobbleFreq * dt;
      pt.x += (pt.vx * flow + currentDrift * depthScale + Math.sin(pt.phase) * pt.wobbleAmp) * dt;
      pt.y += pt.vy * (0.4 + 0.6 * motionScale) * dt;

      if (pt.y > h + 8) {
        pt.y = -8;
        pt.x = Math.random() * w;
      }
      if (pt.x > w + 10) pt.x = -10;
      else if (pt.x < -10) pt.x = w + 10;
    }

    // Bioluminescent motes meander organically in suspension.
    for (let i = 0; i < this.planktonParticles.length; i++) {
      const pt = this.planktonParticles[i];
      const depthScale = pt.depth || 0.75;
      pt.phase += pt.pulseFreq * dt;
      pt.x += (pt.vx * 0.65 * flow + currentDrift * 0.58 * depthScale + Math.cos(pt.phase * 0.5) * 6) * dt;
      pt.y += (pt.vy * motionScale + Math.sin(pt.phase * 0.7) * 4) * dt;

      if (pt.x > w + 14) pt.x = -14;
      else if (pt.x < -14) pt.x = w + 14;
      if (pt.y > h + 14) pt.y = -14;
      else if (pt.y < -14) pt.y = h + 14;
    }

    // Multi-size rising bubbles with subtle velocity modulation, horizontal sway, and surface exit.
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      const depthScale = b.depth || 0.8;
      b.phase += b.wobbleFreq * dt;
      const speedPulse = 1 + Math.sin(b.phase * (b.speedFreq || 0.7)) * 0.14;
      b.y -= b.vy * speedPulse * motionScale * dt;
      b.originX += currentDrift * 0.28 * depthScale * dt;
      b.x = b.originX + Math.sin(b.phase) * b.wobbleAmp;

      if (b.x > w + 24) b.originX -= w + 48;
      else if (b.x < -24) b.originX += w + 48;

      if (b.y < 3) {
        this._resetBubble(b, false);
      }
    }
  }

  /**
   * Render distant mountain silhouettes, mid-ground reefs, flora, seabed,
   * and atmospheric particle layers in proper painter's depth order.
   */
  renderBackLayers(ctx, elapsed, motionScale) {
    this.renderer.drawLayer('farRidges');
    this.renderer.drawLayer('midReef');
    this._renderSeaFans(ctx, elapsed, motionScale);
    this._renderKelp(ctx, elapsed, motionScale);
    this.renderer.drawLayer('seabed');
    this._renderAnemones(ctx, elapsed, motionScale);
    this._renderSeagrass(ctx, elapsed, motionScale);
  }

  renderParticles(ctx, elapsed, motionScale) {
    const p = this.lighting.preset;
    const w = this.renderer.width;
    const h = this.renderer.height;
    const t = elapsed * motionScale;
    const lightIntensity = this.lighting.intensity;
    const particleLight = Math.max(0.45, Math.min(1.45, lightIntensity));

    // 1. Marine snow (depth-varied suspended flecks with subtle illumination inside rays).
    ctx.save();
    for (let i = 0; i < this.snowParticles.length; i++) {
      const pt = this.snowParticles[i];
      const shimmer = 0.72 + 0.28 * Math.sin(pt.phase * 1.4);
      const rayHit = this.lighting.getRayIllumination(pt.x, pt.y, w, h, elapsed, motionScale);
      const rayBoost = 1 + rayHit * (pt.litBoost || 1) * 1.15;
      ctx.globalAlpha = Math.min(0.88, pt.alpha * shimmer * rayBoost * particleLight);
      ctx.fillStyle = rayHit > 0.28 || pt.size > 1.65 ? '#c6f6ff' : '#d2edf6';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (rayHit > 0.38 ? 1.15 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Bioluminescent plankton motes with delicate screen-blended halos.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const boost = (0.55 + p.glowStrength * 0.75) * (0.62 + particleLight * 0.42);
    for (let i = 0; i < this.planktonParticles.length; i++) {
      const pt = this.planktonParticles[i];
      const pulse = 0.35 + 0.65 * Math.pow((Math.sin(pt.phase + t * 0.02) + 1) * 0.5, 1.8);
      const rayHit = this.lighting.getRayIllumination(pt.x, pt.y, w, h, elapsed, motionScale);
      const a = pt.alpha * pulse * boost * (1 + rayHit * 0.45);
      if (a < 0.04) continue;

      const color = pt.hue === 'violet' ? p.coralViolet : p.coralCyan;
      ctx.globalAlpha = Math.min(0.6, a * 0.26);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * 3.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = Math.min(1, a * 0.92);
      ctx.fillStyle = '#e6fcff';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Multi-size bubbles with soft translucent body, rim highlight, specular glint & surface fade.
    const surfaceFadeZone = Math.min(68, Math.max(32, h * 0.095));
    ctx.save();
    for (let i = 0; i < this.bubbles.length; i++) {
      const b = this.bubbles[i];
      const surfaceFade = b.y < surfaceFadeZone ? Math.max(0, b.y / surfaceFadeZone) : 1;
      if (surfaceFade <= 0.02) continue;

      const heightRatio = Math.max(0.4, 1 - b.y / Math.max(1, h));
      const popSpread = b.y < surfaceFadeZone ? 1 + (1 - surfaceFade) * 0.22 : 1;
      const r = b.radius * (0.82 + heightRatio * 0.42) * popSpread;
      const rayHit = this.lighting.getRayIllumination(b.x, b.y, w, h, elapsed, motionScale);
      const alpha = Math.min(0.85, b.alpha * surfaceFade * (0.68 + particleLight * 0.36 + rayHit * 0.25));

      // Delicate translucent interior body sheen.
      ctx.globalAlpha = alpha * 0.2;
      ctx.fillStyle = 'rgba(130, 232, 255, 0.8)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Crisp refractive glass-like rim.
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = 'rgba(176, 244, 255, 0.82)';
      ctx.lineWidth = r > 2.8 ? 1.05 : 0.82;
      ctx.beginPath();
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.stroke();

      // Primary top-left specular highlight.
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.fillStyle = 'rgba(238, 253, 255, 0.94)';
      ctx.beginPath();
      ctx.arc(b.x - r * 0.33, b.y - r * 0.32, Math.max(0.55, r * 0.27), 0, Math.PI * 2);
      ctx.fill();

      // Subtle bottom-right bounce reflection on mid/large bubbles.
      if (r >= 2.2) {
        ctx.globalAlpha = alpha * 0.55;
        ctx.strokeStyle = 'rgba(140, 240, 255, 0.85)';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(b.x, b.y, r * 0.72, Math.PI * 0.14, Math.PI * 0.42);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _renderKelp(ctx, elapsed, motionScale) {
    const p = this.lighting.preset;
    const flow = this.currentStrength;
    const t = elapsed * motionScale * (0.55 + flow * 0.45);
    const lightBoost = Math.max(0.65, Math.min(1.28, 0.72 + this.lighting.intensity * 0.28));

    ctx.save();
    for (let i = 0; i < this.kelpFronds.length; i++) {
      const f = this.kelpFronds[i];
      const segs = f.segments;
      const segLen = f.length / segs;
      const ptsX = f.ptsX;
      const ptsY = f.ptsY;
      ptsX[0] = f.baseX;
      ptsY[0] = f.baseY;

      const depthLean = 0.7 + f.depth * 0.3;
      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        const bend = Math.pow(u, 1.38);
        const wave =
          Math.sin(t * f.swayFreq - u * 3.1 + f.phase) * f.swayAmp * (0.85 + flow * 0.22) * bend +
          Math.sin(t * (f.swayFreq * 0.58) - u * 1.4 + f.phase * 1.7) * (f.swayAmp * 0.35 * bend);
        ptsX[s] = f.baseX + wave + flow * 12 * depthLean * bend;
        ptsY[s] = f.baseY - s * segLen;
      }

      // Draw central flexible stalk.
      ctx.strokeStyle = p.kelpDark;
      ctx.lineWidth = f.thickness;
      ctx.lineCap = 'round';
      ctx.globalAlpha = (0.48 + f.depth * 0.44) * Math.min(1, lightBoost);
      ctx.beginPath();
      ctx.moveTo(ptsX[0], ptsY[0]);
      for (let s = 1; s < segs; s++) {
        const midX = (ptsX[s] + ptsX[s + 1]) * 0.5;
        const midY = (ptsY[s] + ptsY[s + 1]) * 0.5;
        ctx.quadraticCurveTo(ptsX[s], ptsY[s], midX, midY);
      }
      ctx.lineTo(ptsX[segs], ptsY[segs]);
      ctx.stroke();

      // Draw alternating translucent ribbon blades attached along the stalk.
      for (let b = 2; b <= segs; b++) {
        const u = b / segs;
        const side = b % 2 === 0 ? 1 : -1;
        const bladeLen = (24 + (1 - Math.abs(u - 0.52)) * 28) * Math.min(1.1, this.renderer.width / 1150) * (0.78 + f.depth * 0.25);
        const bladeWidth = (6.5 + (1 - u * 0.4) * 4) * (0.82 + f.depth * 0.2);
        const localFlutter = Math.sin(t * (f.swayFreq * 1.75) - u * 4.2 + f.phase + b) * (0.2 + flow * 0.08);
        const bx = ptsX[b];
        const by = ptsY[b];
        const tipX = bx + side * bladeLen * (0.85 + localFlutter) + flow * 7.5;
        const tipY = by - bladeLen * 0.32 + Math.sin(t * 0.9 + b) * (3.5 + flow * 1.4);

        ctx.fillStyle = b > segs * 0.62 ? p.kelpLight : p.kelpDark;
        ctx.globalAlpha = Math.min(0.92, (0.34 + f.depth * 0.28 + u * 0.2) * lightBoost);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(
          bx + side * bladeLen * 0.42,
          by - bladeWidth * 1.35,
          tipX,
          tipY
        );
        ctx.quadraticCurveTo(
          bx + side * bladeLen * 0.48,
          by + bladeWidth * 0.95,
          bx,
          by + 2
        );
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _renderSeaFans(ctx, elapsed, motionScale) {
    const p = this.lighting.preset;
    const flow = this.currentStrength;
    const t = elapsed * motionScale * (0.55 + flow * 0.45);
    const lightBoost = Math.max(0.65, Math.min(1.3, 0.7 + this.lighting.intensity * 0.3));

    for (let i = 0; i < this.seaFans.length; i++) {
      const fan = this.seaFans[i];
      const sway = (Math.sin(t * 0.46 + fan.phase) * 0.085 + 0.03 * flow) * (0.7 + flow * 0.34);
      const color = fan.hue === 'violet' ? p.coralViolet : p.coralTeal;

      ctx.save();
      ctx.translate(fan.x, fan.y);
      ctx.rotate(sway);
      ctx.strokeStyle = color;
      ctx.lineCap = 'round';

      const spokes = 6;
      for (let s = 0; s < spokes; s++) {
        const u = (s / (spokes - 1)) - 0.5;
        const ang = -Math.PI * 0.5 + u * 1.15;
        const len = fan.size * (0.74 + Math.cos(u * Math.PI) * 0.3);
        const ex = Math.cos(ang) * len;
        const ey = Math.sin(ang) * len;

        ctx.globalAlpha = Math.min(0.85, 0.48 * lightBoost);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(ex * 0.45, ey * 0.65, ex, ey);
        ctx.stroke();

        // Secondary delicate fan twigs.
        ctx.globalAlpha = Math.min(0.7, 0.34 * lightBoost);
        ctx.lineWidth = 0.9;
        for (let k = 0.38; k <= 0.82; k += 0.22) {
          const px = ex * k;
          const py = ey * k;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(ang - 0.42) * (len * 0.22), py + Math.sin(ang - 0.42) * (len * 0.22));
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(ang + 0.42) * (len * 0.22), py + Math.sin(ang + 0.42) * (len * 0.22));
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  _renderAnemones(ctx, elapsed, motionScale) {
    const p = this.lighting.preset;
    const flow = this.currentStrength;
    const t = elapsed * motionScale;
    const lightBoost = Math.max(0.6, Math.min(1.35, 0.66 + this.lighting.intensity * 0.34));

    for (let i = 0; i < this.anemones.length; i++) {
      const a = this.anemones[i];
      const tipColor = a.hue === 'violet' ? p.coralViolet : p.coralCyan;

      ctx.save();
      for (let j = 0; j < a.count; j++) {
        const u = j / Math.max(1, a.count - 1) - 0.5;
        const baseX = a.x + u * a.len * 0.9;
        const sway = Math.sin(t * (0.9 + j * 0.08) + a.phase + j * 0.7) * 7.5 * flow + flow * 2.5;
        const tipX = baseX + u * a.len * 0.85 + sway;
        const tipY = a.y - a.len * (0.72 + Math.cos(u * 2.2) * 0.28);

        ctx.strokeStyle = p.rockMid;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.78;
        ctx.beginPath();
        ctx.moveTo(baseX, a.y);
        ctx.quadraticCurveTo(baseX + sway * 0.45, a.y - a.len * 0.46, tipX, tipY);
        ctx.stroke();

        // Bioluminescent glowing tentacle tip.
        ctx.fillStyle = tipColor;
        ctx.globalAlpha = Math.min(1, (0.58 + 0.32 * Math.sin(t * 1.4 + a.phase + j)) * lightBoost);
        ctx.beginPath();
        ctx.arc(tipX, tipY, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _renderSeagrass(ctx, elapsed, motionScale) {
    const p = this.lighting.preset;
    const flow = this.currentStrength;
    const t = elapsed * motionScale * (0.6 + flow * 0.4);
    const lightBoost = Math.max(0.68, Math.min(1.24, 0.74 + this.lighting.intensity * 0.26));

    ctx.save();
    for (let i = 0; i < this.seagrassTufts.length; i++) {
      const blade = this.seagrassTufts[i];
      const sway = Math.sin(t * blade.freq + blade.phase) * blade.amp * (0.8 + flow * 0.25);
      const tipX = blade.baseX + blade.lean + sway + flow * 8.5;
      const tipY = blade.baseY - blade.height;
      const ctrlX = blade.baseX + (blade.lean + sway + flow * 3.2) * 0.38;
      const ctrlY = blade.baseY - blade.height * 0.56;

      ctx.fillStyle = blade.hueShift === 'cyan' ? p.kelpLight : p.kelpDark;
      ctx.globalAlpha = Math.min(0.95, (blade.hueShift === 'cyan' ? 0.62 : 0.84) * lightBoost);
      ctx.beginPath();
      ctx.moveTo(blade.baseX - blade.width * 0.5, blade.baseY);
      ctx.quadraticCurveTo(ctrlX - blade.width * 0.3, ctrlY, tipX, tipY);
      ctx.quadraticCurveTo(ctrlX + blade.width * 0.3, ctrlY, blade.baseX + blade.width * 0.5, blade.baseY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
