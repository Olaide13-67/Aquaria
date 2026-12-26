/**
 * AQUARIA — Canvas 2D Renderer
 * Owns the primary canvas context, safe DPR sizing, offscreen cached layers
 * for expensive procedural scenery, and deterministic seeded utilities.
 */

export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export class Renderer {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('./Performance.js').Performance} performance
   */
  constructor(canvas, performance) {
    this.canvas = canvas;
    this.performance = performance;

    // Opaque context skips browser alpha compositing over the page background.
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!this.ctx) {
      throw new Error('Unable to initialize Canvas 2D rendering context.');
    }

    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.scale = 1;

    /** @type {Map<string, { canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D }>} */
    this._layerCache = new Map();
  }

  /**
   * Resize the primary canvas safely to match its container dimensions.
   * Returns true if dimensions or DPR changed.
   */
  resize(containerWidth, containerHeight) {
    const nextWidth = Math.max(1, Math.floor(containerWidth));
    const nextHeight = Math.max(1, Math.floor(containerHeight));
    const nextDpr = this.performance.getSafeDpr(nextWidth, nextHeight);

    if (
      nextWidth === this.width &&
      nextHeight === this.height &&
      nextDpr === this.dpr
    ) {
      return false;
    }

    this.width = nextWidth;
    this.height = nextHeight;
    this.dpr = nextDpr;
    this.scale = Math.min(nextWidth / 1280, nextHeight / 720);

    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';

    return true;
  }

  /**
   * Acquire or resize a cached offscreen canvas buffer matching the logical
   * viewport size (scaled by effective DPR).
   */
  acquireLayer(key) {
    let entry = this._layerCache.get(key);
    const pixelW = Math.max(1, Math.round(this.width * this.dpr));
    const pixelH = Math.max(1, Math.round(this.height * this.dpr));

    if (!entry) {
      const offCanvas = document.createElement('canvas');
      const offCtx = offCanvas.getContext('2d');
      entry = { canvas: offCanvas, ctx: offCtx };
      this._layerCache.set(key, entry);
    }

    if (entry.canvas.width !== pixelW || entry.canvas.height !== pixelH) {
      entry.canvas.width = pixelW;
      entry.canvas.height = pixelH;
    }

    entry.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    entry.ctx.clearRect(0, 0, this.width, this.height);

    return entry;
  }

  /**
   * Blit a cached offscreen layer onto the active canvas frame.
   */
  drawLayer(key, alpha = 1) {
    const entry = this._layerCache.get(key);
    if (!entry) return;

    const prevAlpha = this.ctx.globalAlpha;
    if (alpha !== 1) {
      this.ctx.globalAlpha = alpha;
    }

    this.ctx.drawImage(entry.canvas, 0, 0, this.width, this.height);

    if (alpha !== 1) {
      this.ctx.globalAlpha = prevAlpha;
    }
  }

  /**
   * Prepare the canvas context for a fresh frame.
   */
  beginFrame() {
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.globalCompositeOperation = 'source-over';
    this.ctx.globalAlpha = 1;
  }

  /**
   * Clean up cached offscreen buffers.
   */
  dispose() {
    this._layerCache.forEach((entry) => {
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    });
    this._layerCache.clear();
  }
}
