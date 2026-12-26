/**
 * AQUARIA — Lighting & Atmospheric Illumination System
 * Manages cohesive deep-ocean color palettes, cached water column backdrop,
 * animated volumetric light rays, undulating water surface meniscus, seabed
 * caustics, and gallery framing vignette.
 */

export const LIGHTING_PRESETS = {
  deep: {
    id: 'deep',
    label: 'Deep',
    zoneLabel: 'Midnight Reef',
    waterTop: '#0e4c6b',
    waterUpperMid: '#072b47',
    waterLowerMid: '#04192e',
    waterAbyss: '#020b18',
    violetTint: 'rgba(92, 68, 178, 0.11)',
    surfaceGlow: 'rgba(72, 224, 245, 0.24)',
    rayColor: [88, 228, 248],
    rayOpacity: 0.125,
    causticColor: 'rgba(96, 236, 255, 0.11)',
    farRidge: '#062038',
    nearRidge: '#05192d',
    rockBase: '#081b2d',
    rockMid: '#0c283e',
    rockRim: 'rgba(74, 214, 238, 0.28)',
    rockShadow: '#030d19',
    sandBack: '#092338',
    sandFront: '#061a2c',
    sandHighlight: 'rgba(78, 200, 224, 0.13)',
    kelpDark: 'rgba(11, 56, 70, 0.88)',
    kelpLight: 'rgba(26, 128, 146, 0.72)',
    coralCyan: '#35e4f5',
    coralTeal: '#15a8b8',
    coralViolet: '#8b68f0',
    glowStrength: 0.42,
    vignetteStrength: 0.56,
  },
  twilight: {
    id: 'twilight',
    label: 'Twilight',
    zoneLabel: 'Twilight Shelf',
    waterTop: '#163f69',
    waterUpperMid: '#0b2447',
    waterLowerMid: '#06142e',
    waterAbyss: '#020816',
    violetTint: 'rgba(122, 86, 210, 0.18)',
    surfaceGlow: 'rgba(104, 198, 255, 0.22)',
    rayColor: [116, 196, 255],
    rayOpacity: 0.105,
    causticColor: 'rgba(112, 202, 255, 0.085)',
    farRidge: '#0a1c3a',
    nearRidge: '#07152e',
    rockBase: '#0a182e',
    rockMid: '#102442',
    rockRim: 'rgba(124, 188, 255, 0.26)',
    rockShadow: '#040a17',
    sandBack: '#0b1e36',
    sandFront: '#071528',
    sandHighlight: 'rgba(114, 178, 238, 0.11)',
    kelpDark: 'rgba(15, 48, 72, 0.88)',
    kelpLight: 'rgba(42, 114, 152, 0.68)',
    coralCyan: '#4cd8ff',
    coralTeal: '#2888c4',
    coralViolet: '#a78bfa',
    glowStrength: 0.56,
    vignetteStrength: 0.62,
  },
  biolume: {
    id: 'biolume',
    label: 'Biolume',
    zoneLabel: 'Abyssal Trench',
    waterTop: '#05273d',
    waterUpperMid: '#031526',
    waterLowerMid: '#020c1a',
    waterAbyss: '#01050c',
    violetTint: 'rgba(104, 64, 214, 0.22)',
    surfaceGlow: 'rgba(34, 211, 238, 0.16)',
    rayColor: [44, 224, 240],
    rayOpacity: 0.068,
    causticColor: 'rgba(46, 232, 255, 0.06)',
    farRidge: '#031324',
    nearRidge: '#020d1b',
    rockBase: '#040f1c',
    rockMid: '#07182b',
    rockRim: 'rgba(56, 238, 255, 0.34)',
    rockShadow: '#01060d',
    sandBack: '#051524',
    sandFront: '#030d18',
    sandHighlight: 'rgba(42, 218, 242, 0.12)',
    kelpDark: 'rgba(7, 36, 48, 0.92)',
    kelpLight: 'rgba(20, 148, 168, 0.72)',
    coralCyan: '#38f2ff',
    coralTeal: '#14d4c8',
    coralViolet: '#9e74ff',
    glowStrength: 0.92,
    vignetteStrength: 0.72,
  },
};

const MIN_INTENSITY = 0.35;
const MAX_INTENSITY = 1.65;

function clampIntensity(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 1.0;
  return Math.round(Math.max(MIN_INTENSITY, Math.min(MAX_INTENSITY, num)) * 100) / 100;
}

export class Lighting {
  /**
   * @param {import('../engine/Renderer.js').Renderer} renderer
   * @param {{ presetId?: string, intensity?: number, raysEnabled?: boolean }} [initial]
   */
  constructor(renderer, initial = {}) {
    this.renderer = renderer;
    const presetId = initial.presetId && LIGHTING_PRESETS[initial.presetId] ? initial.presetId : 'deep';
    this.presetId = presetId;
    this.preset = LIGHTING_PRESETS[presetId];
    this.raysEnabled = typeof initial.raysEnabled === 'boolean' ? initial.raysEnabled : true;

    const intensity = clampIntensity(initial.intensity ?? 1.0);
    this.targetIntensity = intensity;
    this.intensity = intensity;

    /** @type {Array<{x: number, width: number, topWidth: number, slant: number, speed: number, phase: number, freq: number, strength: number}>} */
    this.rays = [];
    this._initRays();
    this._needsBake = true;
  }

  _initRays() {
    this.rays = [
      { x: 0.14, width: 0.16, topWidth: 0.055, slant: 0.11, speed: 0.11, phase: 0.3, freq: 0.27, strength: 0.72 },
      { x: 0.28, width: 0.22, topWidth: 0.075, slant: 0.08, speed: 0.085, phase: 1.7, freq: 0.19, strength: 0.95 },
      { x: 0.44, width: 0.18, topWidth: 0.06, slant: 0.05, speed: 0.13, phase: 3.1, freq: 0.23, strength: 1.0 },
      { x: 0.56, width: 0.26, topWidth: 0.09, slant: 0.02, speed: 0.075, phase: 4.5, freq: 0.17, strength: 0.88 },
      { x: 0.72, width: 0.15, topWidth: 0.05, slant: -0.02, speed: 0.105, phase: 2.4, freq: 0.29, strength: 0.68 },
      { x: 0.85, width: 0.19, topWidth: 0.065, slant: -0.05, speed: 0.09, phase: 5.2, freq: 0.21, strength: 0.62 },
      { x: 0.37, width: 0.11, topWidth: 0.032, slant: 0.06, speed: 0.16, phase: 0.9, freq: 0.34, strength: 0.54 },
    ];
  }

  setPreset(presetId) {
    if (!LIGHTING_PRESETS[presetId] || presetId === this.presetId) {
      return false;
    }
    this.presetId = presetId;
    this.preset = LIGHTING_PRESETS[presetId];
    this._needsBake = true;
    return true;
  }

  setIntensity(value, immediate = false) {
    const next = clampIntensity(value);
    const changed = next !== this.targetIntensity || (immediate && this.intensity !== next);
    this.targetIntensity = next;
    if (immediate) {
      this.intensity = next;
    }
    return changed;
  }

  update(dt, motionScale = 1) {
    const diff = this.targetIntensity - this.intensity;
    if (Math.abs(diff) < 0.001) {
      this.intensity = this.targetIntensity;
      return;
    }
    // Smooth responsive transition easing (freezes when simulation is paused).
    const rate = Math.min(1, dt * (motionScale < 0.5 ? 12 : 7.5));
    this.intensity += diff * rate;
  }

  setRaysEnabled(enabled) {
    this.raysEnabled = Boolean(enabled);
  }

  invalidate() {
    this._needsBake = true;
  }

  /**
   * Fast zero-allocation approximation of whether a point sits inside an
   * active volumetric light shaft (0 = deep shadow, 1 = bright ray core).
   */
  getRayIllumination(x, y, width, height, elapsed, motionScale) {
    if (!this.raysEnabled || height <= 0 || width <= 0) return 0;
    const ny = y / height;
    if (ny > 0.92 || ny < 0) return 0;

    const t = elapsed * motionScale;
    let peak = 0;
    for (let i = 0; i < 4; i++) {
      const ray = this.rays[i];
      const drift = Math.sin(t * ray.speed + ray.phase) * 0.032;
      const sway = Math.cos(t * (ray.speed * 0.63) + ray.phase * 1.4) * 0.018;
      const center = (ray.x + drift + (ray.slant + sway) * ny) * width;
      const halfW = (ray.topWidth + (ray.width - ray.topWidth) * ny) * width * 0.85;
      const dx = Math.abs(x - center);
      if (dx < halfW) {
        const hit = (1 - dx / halfW) * (1 - ny * 0.72) * ray.strength;
        if (hit > peak) peak = hit;
      }
    }
    return peak * Math.min(1.4, this.intensity);
  }

  /**
   * Bake the multi-stop ocean water column gradient, subtle violet refraction,
   * and luminous overhead surface scatter into an offscreen canvas.
   */
  bakeBackdrop() {
    const { ctx } = this.renderer.acquireLayer('backdrop');
    const w = this.renderer.width;
    const h = this.renderer.height;
    const p = this.preset;

    const waterGrad = ctx.createLinearGradient(0, 0, 0, h);
    waterGrad.addColorStop(0, p.waterTop);
    waterGrad.addColorStop(0.24, p.waterUpperMid);
    waterGrad.addColorStop(0.62, p.waterLowerMid);
    waterGrad.addColorStop(1, p.waterAbyss);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, 0, w, h);

    // Broad overhead surface aperture glow slightly left-of-center for natural directionality.
    const surfaceGrad = ctx.createRadialGradient(
      w * 0.44,
      -h * 0.08,
      w * 0.04,
      w * 0.44,
      h * 0.08,
      Math.max(w, h) * 0.66
    );
    surfaceGrad.addColorStop(0, p.surfaceGlow);
    surfaceGrad.addColorStop(0.45, 'rgba(20, 128, 168, 0.09)');
    surfaceGrad.addColorStop(1, 'rgba(2, 10, 22, 0)');
    ctx.fillStyle = surfaceGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle deep violet atmospheric scatter on opposite side of light direction.
    const violetGrad = ctx.createRadialGradient(
      w * 0.78,
      h * 0.48,
      w * 0.05,
      w * 0.78,
      h * 0.48,
      Math.max(w, h) * 0.52
    );
    violetGrad.addColorStop(0, p.violetTint);
    violetGrad.addColorStop(1, 'rgba(40, 20, 90, 0)');
    ctx.fillStyle = violetGrad;
    ctx.fillRect(0, 0, w, h);

    // Faint pelagic depth band near the horizon to visually separate foreground from abyss.
    const horizonGrad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.78);
    horizonGrad.addColorStop(0, 'rgba(18, 120, 152, 0)');
    horizonGrad.addColorStop(0.5, 'rgba(24, 134, 168, 0.06)');
    horizonGrad.addColorStop(1, 'rgba(2, 10, 22, 0)');
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(0, h * 0.42, w, h * 0.36);

    this._needsBake = false;
  }

  /**
   * Draw the cached backdrop layer plus a lightweight dynamic illumination wash
   * driven by user-adjustable lighting intensity (avoids re-baking every tick).
   */
  renderBackdrop(ctx, width, height) {
    if (this._needsBake) {
      this.bakeBackdrop();
    }
    this.renderer.drawLayer('backdrop');

    if (!ctx || !width || !height) return;
    const delta = this.intensity - 1.0;
    if (Math.abs(delta) < 0.01) return;

    ctx.save();
    if (delta < 0) {
      const dim = Math.min(0.46, Math.abs(delta) * 0.62);
      ctx.fillStyle = `rgba(1, 6, 16, ${dim})`;
      ctx.fillRect(0, 0, width, height);
    } else {
      const [r, g, b] = this.preset.rayColor;
      const lift = Math.min(0.32, delta * 0.42);
      ctx.globalCompositeOperation = 'screen';
      const wash = ctx.createRadialGradient(
        width * 0.46,
        -height * 0.08,
        width * 0.05,
        width * 0.46,
        height * 0.14,
        Math.max(width, height) * 0.92
      );
      wash.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${lift})`);
      wash.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${lift * 0.38})`);
      wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  /**
   * Render volumetric-style diagonal light shafts descending from the surface.
   * Drawn with screen blending so overlapping shafts combine smoothly.
   */
  renderLightRays(ctx, width, height, elapsed, qualityTier, motionScale) {
    if (!this.raysEnabled) return;

    const p = this.preset;
    const [r, g, b] = p.rayColor;
    const activeCount = qualityTier === 'low' ? 4 : qualityTier === 'balanced' ? 5 : this.rays.length;
    const t = elapsed * motionScale;
    const iScale = Math.max(0.28, this.intensity);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < activeCount; i++) {
      const ray = this.rays[i];
      const drift = Math.sin(t * ray.speed + ray.phase) * 0.032;
      const sway = Math.cos(t * (ray.speed * 0.63) + ray.phase * 1.4) * 0.018;
      const breathe = 0.68 + 0.32 * Math.sin(t * ray.freq + ray.phase * 0.8);

      const topCenterX = (ray.x + drift) * width;
      const topHalfW = ray.topWidth * width * (0.92 + 0.14 * Math.sin(t * 0.24 + ray.phase));
      const bottomCenterX = topCenterX + (ray.slant + sway) * width;
      const bottomHalfW = ray.width * width * (0.95 + 0.08 * breathe);
      const rayLength = height * 0.96;

      const alpha = Math.min(0.28, p.rayOpacity * ray.strength * breathe * iScale);
      const grad = ctx.createLinearGradient(topCenterX, -20, bottomCenterX, rayLength);
      grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${Math.min(0.42, alpha * 1.45)})`);
      grad.addColorStop(0.28, `rgba(${r}, ${g}, ${b}, ${alpha * 0.85})`);
      grad.addColorStop(0.68, `rgba(${r}, ${g}, ${b}, ${alpha * 0.22})`);
      grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(topCenterX - topHalfW, -16);
      ctx.lineTo(topCenterX + topHalfW, -16);
      ctx.lineTo(bottomCenterX + bottomHalfW, rayLength);
      ctx.lineTo(bottomCenterX - bottomHalfW, rayLength);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Subtle shimmering surface meniscus viewed from beneath the water.
   */
  renderSurfaceMeniscus(ctx, width, height, elapsed, motionScale) {
    const t = elapsed * motionScale;
    const baseDepth = Math.min(28, height * 0.042);
    const iScale = Math.max(0.32, Math.min(1.45, this.intensity));

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Two gentle overlapping wave ribbons for organic surface shimmer.
    for (let layer = 0; layer < 2; layer++) {
      const alpha = (layer === 0 ? 0.18 : 0.11) * iScale;
      const amp = layer === 0 ? 5.5 : 8;
      const speed = layer === 0 ? 0.65 : -0.44;
      const freq = layer === 0 ? 0.0085 : 0.0052;
      const yOffset = layer === 0 ? 4 : 11;

      const grad = ctx.createLinearGradient(0, 0, 0, baseDepth + yOffset + amp * 2);
      grad.addColorStop(0, `rgba(110, 238, 255, ${alpha})`);
      grad.addColorStop(0.65, `rgba(56, 198, 232, ${alpha * 0.35})`);
      grad.addColorStop(1, 'rgba(18, 92, 128, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const step = Math.max(24, Math.floor(width / 28));
      for (let x = 0; x <= width + step; x += step) {
        const wave =
          Math.sin(x * freq + t * speed) * amp +
          Math.sin(x * freq * 1.9 - t * speed * 0.72 + layer * 1.7) * (amp * 0.42);
        ctx.lineTo(x, baseDepth * 0.55 + yOffset + wave);
      }
      ctx.lineTo(width, 0);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Soft drifting caustic shimmer bands projected across the seabed floor.
   */
  renderCaustics(ctx, width, height, elapsed, motionScale, getFloorY) {
    if (!this.raysEnabled) return;

    const t = elapsed * motionScale;
    const p = this.preset;
    const iScale = Math.max(0.25, Math.min(1.4, this.intensity));

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = iScale;
    ctx.fillStyle = p.causticColor;

    const patches = 6;
    for (let i = 0; i < patches; i++) {
      const base = 0.14 + (i / (patches - 1)) * 0.72;
      const driftX = Math.sin(t * (0.21 + i * 0.03) + i * 1.8) * 0.045;
      const cx = (base + driftX) * width;
      const cy = getFloorY(cx) + 14 + Math.sin(t * 0.34 + i * 2.1) * 6;
      const rx = (56 + (i % 3) * 28) * Math.min(1.25, width / 1200) * (0.9 + 0.16 * Math.cos(t * 0.42 + i));
      const ry = 8 + (i % 2) * 5;

      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
      grad.addColorStop(0, p.causticColor);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Soft bioluminescent aura blooms anchored around coral colonies.
   */
  renderBioluminescentGlows(ctx, anchors, elapsed, motionScale) {
    if (!anchors.length) return;

    const t = elapsed * motionScale;
    const strength = this.preset.glowStrength * Math.max(0.32, Math.min(1.5, this.intensity));

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const pulse = 0.68 + 0.32 * Math.sin(t * a.speed + a.phase);
      const radius = a.radius * (0.95 + 0.08 * pulse);
      const alpha = Math.min(0.65, a.intensity * strength * pulse);

      const grad = ctx.createRadialGradient(a.x, a.y, 1, a.x, a.y, radius);
      if (a.hue === 'violet') {
        grad.addColorStop(0, `rgba(158, 116, 255, ${alpha})`);
        grad.addColorStop(0.5, `rgba(104, 72, 224, ${alpha * 0.35})`);
        grad.addColorStop(1, 'rgba(60, 40, 140, 0)');
      } else {
        grad.addColorStop(0, `rgba(56, 240, 255, ${alpha})`);
        grad.addColorStop(0.45, `rgba(20, 184, 198, ${alpha * 0.32})`);
        grad.addColorStop(1, 'rgba(6, 72, 92, 0)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(a.x, a.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /**
   * Gentle edge vignette evoking thick low-iron gallery aquarium glass.
   */
  renderVignette(ctx, width, height) {
    const vShift = (1.0 - this.intensity) * 0.16;
    const v = Math.max(0.28, Math.min(0.86, this.preset.vignetteStrength + vShift));
    const maxR = Math.hypot(width * 0.56, height * 0.58);

    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.45,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.48,
      maxR
    );
    grad.addColorStop(0, 'rgba(1, 6, 14, 0)');
    grad.addColorStop(0.72, `rgba(1, 7, 16, ${v * 0.35})`);
    grad.addColorStop(1, `rgba(1, 5, 12, ${v})`);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
}
