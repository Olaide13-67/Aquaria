/**
 * AQUARIA — Stage 6: Photography Mode Canvas Capture System
 * Captures the live primary Aquarium Canvas directly at its actual backing
 * dimensions (honoring safe devicePixelRatio) as a clean, watermark-free PNG.
 *
 * Uses canvas.toBlob('image/png') as the primary export path with a graceful
 * fallback to canvas.toDataURL('image/png'), revokes Object URLs promptly, and
 * retains zero image/blob buffers in memory after download dispatch.
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Format a sensible local-time PNG filename:
 * "aquaria-capture-YYYY-MM-DD-HH-MM-SS.png"
 */
export function formatCaptureFilename(date = new Date()) {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `aquaria-capture-${yyyy}-${mm}-${dd}-${hh}-${min}-${ss}.png`;
}

/**
 * Estimate raw byte size of a base64 PNG data URL without keeping extra copies.
 */
function estimateDataUrlBytes(dataUrl) {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const base64Len = dataUrl.length - commaIdx - 1;
  const padding = dataUrl.endsWith('==') ? 2 : dataUrl.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64Len * 3) / 4) - padding);
}

/**
 * Dispatch a browser download using a transient anchor element.
 */
function triggerDownload(url, filename, onCleanup) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    if (onCleanup) {
      onCleanup();
    }
  }
}

export class PhotographySystem {
  constructor() {
    this._capturing = false;
    /** @type {null | { filename: string, mimeType: string, width: number, height: number, byteSize: number, method: string, capturedAt: number }} */
    this.lastCaptureMeta = null;
    this.captureCount = 0;
  }

  get isCapturing() {
    return this._capturing;
  }

  /**
   * Capture the primary aquarium canvas as a clean downloadable PNG.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {{ renderCleanFrame?: () => void }} [options]
   * @returns {Promise<{ ok: true, filename: string, mimeType: string, width: number, height: number, byteSize: number, method: 'toBlob'|'toDataURL', capturedAt: number } | { ok: false, error: string }>}
   */
  async capture(canvas, options = {}) {
    if (this._capturing) {
      return { ok: false, error: 'A capture is already in progress.' };
    }

    if (!(canvas instanceof HTMLCanvasElement)) {
      return { ok: false, error: 'Aquarium canvas is unavailable.' };
    }

    const width = canvas.width;
    const height = canvas.height;
    if (!width || !height) {
      return { ok: false, error: 'Aquarium canvas has empty dimensions.' };
    }

    this._capturing = true;
    const filename = formatCaptureFilename(new Date());

    try {
      // Paint a fresh clean frame synchronously immediately prior to encoding so
      // even desynchronized or paused contexts contain the exact current image
      // with zero selection outlines.
      if (typeof options.renderCleanFrame === 'function') {
        options.renderCleanFrame();
      }

      // Preferred path: binary PNG Blob (memory-efficient, avoids large base64 strings).
      let result = null;
      if (typeof canvas.toBlob === 'function') {
        result = await this._exportViaToBlob(canvas, filename, width, height);
      }

      // Graceful fallback for browsers or environments where toBlob is absent or returns null.
      if (!result) {
        result = this._exportViaToDataUrl(canvas, filename, width, height);
      }

      if (!result.ok) {
        return result;
      }

      this.captureCount += 1;
      this.lastCaptureMeta = {
        filename: result.filename,
        mimeType: result.mimeType,
        width: result.width,
        height: result.height,
        byteSize: result.byteSize,
        method: result.method,
        capturedAt: result.capturedAt,
      };
      return result;
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to export aquarium image.';
      return { ok: false, error: msg };
    } finally {
      this._capturing = false;
    }
  }

  /**
   * @returns {Promise<null | { ok: true, filename: string, mimeType: string, width: number, height: number, byteSize: number, method: 'toBlob', capturedAt: number }>}
   */
  _exportViaToBlob(canvas, filename, width, height) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        resolve(val);
      };

      try {
        canvas.toBlob((blob) => {
          if (!blob || blob.size === 0 || blob.type !== 'image/png') {
            done(null);
            return;
          }

          let objectUrl = null;
          try {
            objectUrl = URL.createObjectURL(blob);
            const urlToRevoke = objectUrl;
            triggerDownload(objectUrl, filename, () => {
              // Defer revocation briefly so browsers finish starting the download stream,
              // then promptly release the blob backing memory.
              window.setTimeout(() => {
                URL.revokeObjectURL(urlToRevoke);
              }, 1000);
            });
            objectUrl = null;

            done({
              ok: true,
              filename,
              mimeType: blob.type,
              width,
              height,
              byteSize: blob.size,
              method: 'toBlob',
              capturedAt: Date.now(),
            });
          } catch (err) {
            if (objectUrl) {
              URL.revokeObjectURL(objectUrl);
            }
            reject(err);
          }
        }, 'image/png');
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * @returns {{ ok: true, filename: string, mimeType: string, width: number, height: number, byteSize: number, method: 'toDataURL', capturedAt: number } | { ok: false, error: string }}
   */
  _exportViaToDataUrl(canvas, filename, width, height) {
    if (typeof canvas.toDataURL !== 'function') {
      return { ok: false, error: 'Image export is not supported in this browser.' };
    }

    const dataUrl = canvas.toDataURL('image/png');
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png;base64,')) {
      return { ok: false, error: 'Browser did not return a valid PNG image.' };
    }

    triggerDownload(dataUrl, filename);

    return {
      ok: true,
      filename,
      mimeType: 'image/png',
      width,
      height,
      byteSize: estimateDataUrlBytes(dataUrl),
      method: 'toDataURL',
      capturedAt: Date.now(),
    };
  }
}
